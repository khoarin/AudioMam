using System.Net;
using System.Net.Http.Json;
using AudioMam.Infrastructure.Persistence;
using FluentAssertions;
using Npgsql;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// US3 contract tests — GET/PUT /folders/{id}/access plus the end-to-end SC-004 allow/deny matrix.
/// The API authenticates the single admin user, so foreign ownership is seeded directly at the
/// database level (extra user + folders); admin is the probe actor for member / non-member /
/// inherited / overridden / union outcomes, and denied reads must return the not-found shape.
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class FolderAccessEndpointsTests : IAsyncLifetime
{
    private readonly CatalogApiFactory _factory;

    public FolderAccessEndpointsTests(CatalogApiFactory factory) => _factory = factory;

    Task IAsyncLifetime.InitializeAsync() => _factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private sealed record FolderResponse(Guid Id, string Name);
    private sealed record AccessGrantDto(Guid GroupId, string[] Rights);
    private sealed record FolderAccessResponse(List<AccessGrantDto> Grants);
    private sealed record ContentsResponse(List<FolderResponse> Folders);

    private static async Task<string?> CodeOf(HttpResponseMessage res)
    {
        var problem = await res.Content.ReadFromJsonAsync<Dictionary<string, object>>();
        return problem is not null && problem.TryGetValue("code", out var code) ? code.ToString() : null;
    }

    /// <summary>Seeds a foreign user and a root folder (optionally a child) owned by them,
    /// bypassing the API (which always acts as admin).</summary>
    private async Task<(Guid OwnerId, Guid RootId, Guid ChildId)> SeedForeignTreeAsync()
    {
        var ownerId = Guid.NewGuid();
        var rootId = Guid.NewGuid();
        var childId = Guid.NewGuid();
        await using var conn = new NpgsqlConnection(_factory.ConnectionString);
        await conn.OpenAsync();
        await using var cmd = new NpgsqlCommand(
            $"""
            INSERT INTO identity.users (id, username, primary_group_id)
                VALUES ('{ownerId}', 'user-{ownerId:N}', '{SeedIds.DefaultGroup.Value}');
            INSERT INTO catalog.folders (id, name, name_key, parent_id, owner_id, is_personal, depth)
                VALUES ('{rootId}', 'Foreign', 'foreign-{rootId:N}', NULL, '{ownerId}', false, 1);
            INSERT INTO catalog.folders (id, name, name_key, parent_id, owner_id, is_personal, depth)
                VALUES ('{childId}', 'Foreign child', 'foreign-child', '{rootId}', '{ownerId}', false, 2);
            """, conn);
        await cmd.ExecuteNonQueryAsync();
        return (ownerId, rootId, childId);
    }

    private async Task GrantAsync(Guid folderId, Guid groupId, bool browse, bool read, bool write, bool delete)
    {
        await using var conn = new NpgsqlConnection(_factory.ConnectionString);
        await conn.OpenAsync();
        await using var cmd = new NpgsqlCommand(
            "INSERT INTO catalog.folder_access_grants (folder_id, group_id, can_browse, can_read, can_write, can_delete) " +
            "VALUES (@f, @g, @b, @r, @w, @d)", conn);
        cmd.Parameters.AddWithValue("f", folderId);
        cmd.Parameters.AddWithValue("g", groupId);
        cmd.Parameters.AddWithValue("b", browse);
        cmd.Parameters.AddWithValue("r", read);
        cmd.Parameters.AddWithValue("w", write);
        cmd.Parameters.AddWithValue("d", delete);
        await cmd.ExecuteNonQueryAsync();
    }

    private async Task<Guid> CreateGroupWithoutAdminAsync(HttpClient client, string name)
    {
        var res = await client.PostAsJsonAsync("/api/groups", new { name });
        res.StatusCode.Should().Be(HttpStatusCode.Created);
        return (await res.Content.ReadFromJsonAsync<Dictionary<string, object>>())!["id"] is { } id
            ? Guid.Parse(id.ToString()!)
            : throw new InvalidOperationException("no id");
    }

    // --- Grant management (owner-only PUT, FR-011) ---

    [Fact]
    public async Task Owner_sets_and_reads_back_the_grant_set()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = (await (await client.PostAsJsonAsync("/api/folders", new { name = "Mine" }))
            .Content.ReadFromJsonAsync<FolderResponse>())!;

        var put = await client.PutAsJsonAsync($"/api/folders/{folder.Id}/access",
            new { grants = new[] { new { groupId = SeedIds.DefaultGroup.Value, rights = new[] { "browse", "read" } } } });
        put.StatusCode.Should().Be(HttpStatusCode.NoContent);

        var access = await client.GetFromJsonAsync<FolderAccessResponse>($"/api/folders/{folder.Id}/access");
        var grant = access!.Grants.Should().ContainSingle().Subject;
        grant.GroupId.Should().Be(SeedIds.DefaultGroup.Value);
        grant.Rights.Should().BeEquivalentTo("browse", "read");
    }

    [Fact]
    public async Task Put_replaces_the_full_set_atomically()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = (await (await client.PostAsJsonAsync("/api/folders", new { name = "Mine" }))
            .Content.ReadFromJsonAsync<FolderResponse>())!;
        var second = await CreateGroupWithoutAdminAsync(client, "Editors");
        await client.PutAsJsonAsync($"/api/folders/{folder.Id}/access",
            new { grants = new[] { new { groupId = SeedIds.DefaultGroup.Value, rights = new[] { "browse" } } } });

        await client.PutAsJsonAsync($"/api/folders/{folder.Id}/access",
            new { grants = new[] { new { groupId = second, rights = new[] { "read" } } } });

        var access = await client.GetFromJsonAsync<FolderAccessResponse>($"/api/folders/{folder.Id}/access");
        access!.Grants.Should().ContainSingle().Which.GroupId.Should().Be(second);
    }

    [Fact]
    public async Task Non_owner_put_is_403_denied()
    {
        var (_, rootId, _) = await SeedForeignTreeAsync();
        var client = await _factory.CreateAuthenticatedClientAsync();
        var admin = SeedIds.DefaultGroup.Value;

        // Admin can see the folder (grant browse via direct seed) but is not the owner.
        await GrantAsync(rootId, admin, browse: true, read: true, write: true, delete: true);
        var res = await client.PutAsJsonAsync($"/api/folders/{rootId}/access",
            new { grants = new[] { new { groupId = admin, rights = new[] { "browse" } } } });

        res.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await CodeOf(res)).Should().Be("catalog.access.denied");
    }

    [Theory]
    [InlineData("")]      // empty rights set
    [InlineData("fly")]   // unrecognized right
    public async Task Invalid_grants_are_rejected(string right)
    {
        string[] rights = right.Length == 0 ? [] : [right];
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = (await (await client.PostAsJsonAsync("/api/folders", new { name = "Mine" }))
            .Content.ReadFromJsonAsync<FolderResponse>())!;

        var res = await client.PutAsJsonAsync($"/api/folders/{folder.Id}/access",
            new { grants = new[] { new { groupId = SeedIds.DefaultGroup.Value, rights } } });

        res.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await CodeOf(res)).Should().Be("catalog.access.invalid_grant");
    }

    [Fact]
    public async Task Unknown_group_in_a_grant_is_422()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = (await (await client.PostAsJsonAsync("/api/folders", new { name = "Mine" }))
            .Content.ReadFromJsonAsync<FolderResponse>())!;

        var res = await client.PutAsJsonAsync($"/api/folders/{folder.Id}/access",
            new { grants = new[] { new { groupId = Guid.NewGuid(), rights = new[] { "browse" } } } });

        res.StatusCode.Should().Be((HttpStatusCode)422);
        (await CodeOf(res)).Should().Be("catalog.reference.unknown");
    }

    // --- SC-004 matrix with admin as the probe actor on a foreign tree ---

    [Fact]
    public async Task Foreign_folder_without_any_grant_is_hidden_as_not_found()
    {
        var (_, rootId, _) = await SeedForeignTreeAsync();
        var client = await _factory.CreateAuthenticatedClientAsync();

        var browse = await client.GetAsync($"/api/folders/{rootId}/contents");
        browse.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await CodeOf(browse)).Should().Be("catalog.folder.not_found"); // no existence leak

        (await client.GetAsync($"/api/folders/{rootId}/access"))
            .StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Granted_read_allows_browse_and_read_but_denies_write_and_delete()
    {
        var (_, rootId, _) = await SeedForeignTreeAsync();
        await GrantAsync(rootId, SeedIds.DefaultGroup.Value, browse: true, read: true, write: false, delete: false);
        var client = await _factory.CreateAuthenticatedClientAsync();

        (await client.GetAsync($"/api/folders/{rootId}/contents")).StatusCode.Should().Be(HttpStatusCode.OK);

        var write = await client.PostAsJsonAsync($"/api/folders/{rootId}/files", new { name = "Take 1" });
        write.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        (await CodeOf(write)).Should().Be("catalog.access.denied");

        var rename = await client.PatchAsJsonAsync($"/api/folders/{rootId}", new { name = "Renamed" });
        rename.StatusCode.Should().Be(HttpStatusCode.Forbidden);

        var delete = await client.DeleteAsync($"/api/folders/{rootId}");
        delete.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task Write_grant_allows_creating_files_and_child_folders()
    {
        var (_, rootId, _) = await SeedForeignTreeAsync();
        await GrantAsync(rootId, SeedIds.DefaultGroup.Value, browse: true, read: true, write: true, delete: false);
        var client = await _factory.CreateAuthenticatedClientAsync();

        (await client.PostAsJsonAsync($"/api/folders/{rootId}/files", new { name = "Take 1" }))
            .StatusCode.Should().Be(HttpStatusCode.Created);
        (await client.PostAsJsonAsync("/api/folders", new { name = "Sub", parentId = rootId }))
            .StatusCode.Should().Be(HttpStatusCode.Created);
    }

    [Fact]
    public async Task Child_inherits_the_parents_grants()
    {
        var (_, rootId, childId) = await SeedForeignTreeAsync();
        await GrantAsync(rootId, SeedIds.DefaultGroup.Value, browse: true, read: true, write: false, delete: false);
        var client = await _factory.CreateAuthenticatedClientAsync();

        (await client.GetAsync($"/api/folders/{childId}/contents")).StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Explicit_child_grants_override_the_inherited_ones()
    {
        var (_, rootId, childId) = await SeedForeignTreeAsync();
        var client = await _factory.CreateAuthenticatedClientAsync();
        await GrantAsync(rootId, SeedIds.DefaultGroup.Value, browse: true, read: true, write: true, delete: true);
        // The child grants to a group admin is NOT in → the parent's grant no longer applies there.
        var strangers = await CreateGroupWithoutAdminAsync(client, "Strangers");
        await GrantAsync(childId, strangers, browse: true, read: true, write: false, delete: false);

        (await client.GetAsync($"/api/folders/{rootId}/contents")).StatusCode.Should().Be(HttpStatusCode.OK);
        (await client.GetAsync($"/api/folders/{childId}/contents")).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Union_across_multiple_group_memberships()
    {
        var (_, rootId, _) = await SeedForeignTreeAsync();
        var client = await _factory.CreateAuthenticatedClientAsync();
        var second = await CreateGroupWithoutAdminAsync(client, "Editors");
        (await client.PutAsync($"/api/groups/{second}/members/{SeedIds.AdminUser.Value}", null))
            .StatusCode.Should().Be(HttpStatusCode.NoContent);
        await GrantAsync(rootId, SeedIds.DefaultGroup.Value, browse: true, read: false, write: false, delete: false);
        await GrantAsync(rootId, second, browse: false, read: false, write: true, delete: false);

        // browse from Default ∪ write from Editors ⇒ creating a file succeeds.
        (await client.PostAsJsonAsync($"/api/folders/{rootId}/files", new { name = "Take 1" }))
            .StatusCode.Should().Be(HttpStatusCode.Created);
    }

    [Fact]
    public async Task File_in_a_foreign_folder_without_read_is_hidden_as_not_found()
    {
        var (ownerId, rootId, _) = await SeedForeignTreeAsync();
        var fileId = Guid.NewGuid();
        await using (var conn = new NpgsqlConnection(_factory.ConnectionString))
        {
            await conn.OpenAsync();
            await using var cmd = new NpgsqlCommand(
                $"""
                INSERT INTO catalog.files (id, folder_id, name, name_key, owner_id, group_id, category_id, status_id, is_deleted)
                VALUES ('{fileId}', '{rootId}', 'Secret', 'secret', '{ownerId}',
                        '{SeedIds.DefaultGroup.Value}', '{SeedIds.UncategorizedCategory.Value}',
                        '{SeedIds.StatusNew.Value}', false);
                """, conn);
            await cmd.ExecuteNonQueryAsync();
        }
        var client = await _factory.CreateAuthenticatedClientAsync();

        var res = await client.GetAsync($"/api/files/{fileId}");

        res.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await CodeOf(res)).Should().Be("catalog.file.not_found");
    }
}
