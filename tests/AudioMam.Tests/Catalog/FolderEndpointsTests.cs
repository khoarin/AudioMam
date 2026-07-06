using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// End-to-end Catalog endpoint + Dapper repository tests against a real PostgreSQL container.
/// Covers list-roots/browse/create/rename/delete, name uniqueness (FR-006), depth (FR-007),
/// soft-delete cascade (FR-004), durable round-trip (FR-008), and Vietnamese text (FR-013).
/// </summary>
public sealed class FolderEndpointsTests : IClassFixture<CatalogApiFactory>, IAsyncLifetime
{
    private readonly CatalogApiFactory _factory;

    public FolderEndpointsTests(CatalogApiFactory factory) => _factory = factory;

    Task IAsyncLifetime.InitializeAsync() => _factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private sealed record FolderResponse(Guid Id, string Name, Guid? ParentId, Guid OwnerId, bool IsPersonal);
    private sealed record FileResponse(Guid Id, string Name);
    private sealed record ContentsResponse(List<FolderResponse> Folders, List<FileResponse> Files);

    private static async Task<FolderResponse> CreateAsync(HttpClient client, string name, Guid? parentId = null)
    {
        var res = await client.PostAsJsonAsync("/api/folders", new { name, parentId });
        res.StatusCode.Should().Be(HttpStatusCode.Created);
        return (await res.Content.ReadFromJsonAsync<FolderResponse>())!;
    }

    private static async Task<string?> CodeOf(HttpResponseMessage res)
    {
        var problem = await res.Content.ReadFromJsonAsync<Dictionary<string, object>>();
        return problem is not null && problem.TryGetValue("code", out var code) ? code.ToString() : null;
    }

    [Fact]
    public async Task Listing_roots_without_a_session_returns_401()
    {
        var client = _factory.CreateClient();
        var res = await client.GetAsync("/api/folders");
        res.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Create_root_then_list_roots_returns_it()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var created = await CreateAsync(client, "Newsroom");

        created.ParentId.Should().BeNull();
        var roots = await client.GetFromJsonAsync<List<FolderResponse>>("/api/folders");
        roots!.Select(r => r.Name).Should().ContainSingle().Which.Should().Be("Newsroom");
    }

    [Fact]
    public async Task Create_duplicate_name_case_insensitive_returns_409()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        await CreateAsync(client, "Newsroom");

        var res = await client.PostAsJsonAsync("/api/folders", new { name = "newsroom" });

        res.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await CodeOf(res)).Should().Be("catalog.folder.duplicate_name");
    }

    [Fact]
    public async Task Create_empty_name_returns_400()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var res = await client.PostAsJsonAsync("/api/folders", new { name = "   " });

        res.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await CodeOf(res)).Should().Be("catalog.folder.invalid_name");
    }

    [Fact]
    public async Task Create_child_under_missing_parent_returns_404()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var res = await client.PostAsJsonAsync("/api/folders", new { name = "Child", parentId = Guid.NewGuid() });

        res.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await CodeOf(res)).Should().Be("catalog.folder.not_found");
    }

    [Fact]
    public async Task Browse_returns_child_folders_and_empty_files()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var root = await CreateAsync(client, "Newsroom");
        await CreateAsync(client, "Sports", root.Id);

        var contents = await client.GetFromJsonAsync<ContentsResponse>($"/api/folders/{root.Id}/contents");

        contents!.Folders.Select(f => f.Name).Should().ContainSingle().Which.Should().Be("Sports");
        contents.Files.Should().BeEmpty();
    }

    [Fact]
    public async Task Creating_beyond_max_depth_returns_400()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var current = await CreateAsync(client, "L1"); // depth 1
        for (var depth = 2; depth <= 3; depth++)
            current = await CreateAsync(client, $"L{depth}", current.Id); // depths 2..3 (max 3, FR-017)

        var res = await client.PostAsJsonAsync("/api/folders", new { name = "L4", parentId = current.Id });

        res.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await CodeOf(res)).Should().Be("catalog.folder.depth_exceeded");
    }

    [Fact]
    public async Task Rename_changes_the_name_and_persists()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var root = await CreateAsync(client, "Newsroom");

        var res = await client.PatchAsJsonAsync($"/api/folders/{root.Id}", new { name = "Sports" });
        res.StatusCode.Should().Be(HttpStatusCode.OK);

        var roots = await client.GetFromJsonAsync<List<FolderResponse>>("/api/folders");
        roots!.Select(r => r.Name).Should().ContainSingle().Which.Should().Be("Sports");
    }

    [Fact]
    public async Task Rename_to_a_duplicate_sibling_returns_409()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        await CreateAsync(client, "Newsroom");
        var second = await CreateAsync(client, "Archive");

        var res = await client.PatchAsJsonAsync($"/api/folders/{second.Id}", new { name = "newsroom" });

        res.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await CodeOf(res)).Should().Be("catalog.folder.duplicate_name");
    }

    [Fact]
    public async Task Delete_soft_deletes_the_subtree_and_is_durable()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var root = await CreateAsync(client, "Newsroom");
        await CreateAsync(client, "Sports", root.Id);

        var del = await client.DeleteAsync($"/api/folders/{root.Id}");
        del.StatusCode.Should().Be(HttpStatusCode.NoContent);

        // Gone from roots, and a fresh client (new session/scope) still sees it gone (durable).
        var freshClient = await _factory.CreateAuthenticatedClientAsync();
        var roots = await freshClient.GetFromJsonAsync<List<FolderResponse>>("/api/folders");
        roots!.Should().BeEmpty();

        // The child cascaded (browsing the deleted root is now 404).
        var browse = await freshClient.GetAsync($"/api/folders/{root.Id}/contents");
        browse.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Vietnamese_folder_name_round_trips_intact()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        const string name = "Bản tin thời sự"; // diacritics
        await CreateAsync(client, name);

        var roots = await client.GetFromJsonAsync<List<FolderResponse>>("/api/folders");

        roots!.Single().Name.Should().Be(name);
    }
}
