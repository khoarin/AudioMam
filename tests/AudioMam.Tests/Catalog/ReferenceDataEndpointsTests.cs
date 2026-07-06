using System.Net;
using System.Net.Http.Json;
using AudioMam.Infrastructure.Persistence;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// US2 contract tests: category taxonomy round-trip (FR-008) with sibling-uniqueness and in-use
/// protection (FR-010), the fixed status set (FR-009), and groups + idempotent membership
/// (FR-007), all against the real pipeline + PostgreSQL with the V4 seeds.
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class ReferenceDataEndpointsTests : IAsyncLifetime
{
    private readonly CatalogApiFactory _factory;

    public ReferenceDataEndpointsTests(CatalogApiFactory factory) => _factory = factory;

    Task IAsyncLifetime.InitializeAsync() => _factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private sealed record CategoryNode(Guid Id, string Name, bool IsSystem, List<CategoryNode> Children);
    private sealed record StatusResponse(Guid Id, string Code, bool IsInitial);
    private sealed record GroupResponse(Guid Id, string Name, List<Guid> MemberIds);
    private sealed record FolderResponse(Guid Id);

    private static async Task<string?> CodeOf(HttpResponseMessage res)
    {
        var problem = await res.Content.ReadFromJsonAsync<Dictionary<string, object>>();
        return problem is not null && problem.TryGetValue("code", out var code) ? code.ToString() : null;
    }

    private static async Task<CategoryNode> CreateCategoryAsync(HttpClient client, string name, Guid? parentId = null)
    {
        var res = await client.PostAsJsonAsync("/api/categories", new { name, parentId });
        res.StatusCode.Should().Be(HttpStatusCode.Created);
        return (await res.Content.ReadFromJsonAsync<CategoryNode>())!;
    }

    // --- Categories ---

    [Fact]
    public async Task Taxonomy_round_trips_as_a_tree_with_Vietnamese_labels()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var root = await CreateCategoryAsync(client, "Tin tức");
        await CreateCategoryAsync(client, "Thời sự", root.Id);

        // Fresh session — durability across scopes (SC-002).
        var freshClient = await _factory.CreateAuthenticatedClientAsync();
        var tree = await freshClient.GetFromJsonAsync<List<CategoryNode>>("/api/categories");

        var created = tree!.Single(n => !n.IsSystem);
        created.Name.Should().Be("Tin tức");
        created.Children.Should().ContainSingle().Which.Name.Should().Be("Thời sự");
        tree.Should().Contain(n => n.IsSystem && n.Name == "Uncategorized");
    }

    [Fact]
    public async Task Duplicate_sibling_name_including_diacritic_variant_returns_409()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        await CreateCategoryAsync(client, "Thời sự");

        var res = await client.PostAsJsonAsync("/api/categories",
            new { name = "THỜI SỰ".Normalize(System.Text.NormalizationForm.FormD) });

        res.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await CodeOf(res)).Should().Be("catalog.category.duplicate_name");
    }

    [Fact]
    public async Task Create_under_missing_parent_returns_404()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();

        var res = await client.PostAsJsonAsync("/api/categories",
            new { name = "Orphan", parentId = Guid.NewGuid() });

        res.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await CodeOf(res)).Should().Be("catalog.category.not_found");
    }

    [Fact]
    public async Task Rename_persists_and_system_node_is_refused()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var node = await CreateCategoryAsync(client, "Old");

        (await client.PatchAsJsonAsync($"/api/categories/{node.Id}", new { name = "Mới" }))
            .StatusCode.Should().Be(HttpStatusCode.NoContent);

        var tree = await client.GetFromJsonAsync<List<CategoryNode>>("/api/categories");
        tree!.Should().Contain(n => n.Name == "Mới");

        var system = tree.Single(n => n.IsSystem);
        var refused = await client.PatchAsJsonAsync($"/api/categories/{system.Id}", new { name = "Other" });
        refused.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await CodeOf(refused)).Should().Be("catalog.category.system_node");
    }

    [Fact]
    public async Task Delete_is_refused_while_in_use_and_allowed_when_empty()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var root = await CreateCategoryAsync(client, "Tin tức");
        var child = await CreateCategoryAsync(client, "Thời sự", root.Id);

        // Has a child → refused.
        var withChild = await client.DeleteAsync($"/api/categories/{root.Id}");
        withChild.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await CodeOf(withChild)).Should().Be("catalog.category.in_use");

        // Referenced by a live file → refused.
        var folder = (await (await client.PostAsJsonAsync("/api/folders", new { name = "Newsroom" }))
            .Content.ReadFromJsonAsync<FolderResponse>())!;
        await client.PostAsJsonAsync($"/api/folders/{folder.Id}/files",
            new { name = "Take 1", categoryId = child.Id });
        var referenced = await client.DeleteAsync($"/api/categories/{child.Id}");
        referenced.StatusCode.Should().Be(HttpStatusCode.Conflict);

        // Unreferenced leaf → deleted.
        var leaf = await CreateCategoryAsync(client, "Giải trí");
        (await client.DeleteAsync($"/api/categories/{leaf.Id}")).StatusCode.Should().Be(HttpStatusCode.NoContent);
    }

    [Fact]
    public async Task Deleting_the_system_node_is_refused()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();

        var res = await client.DeleteAsync($"/api/categories/{SeedIds.UncategorizedCategory.Value}");

        res.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await CodeOf(res)).Should().Be("catalog.category.system_node");
    }

    // --- Statuses ---

    [Fact]
    public async Task Statuses_return_the_fixed_seeded_set_with_New_initial()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();

        var statuses = await client.GetFromJsonAsync<List<StatusResponse>>("/api/statuses");

        statuses!.Select(s => s.Code).Should().BeEquivalentTo("New", "Ready", "OnAir", "Archived");
        statuses.Single(s => s.IsInitial).Code.Should().Be("New");
    }

    [Fact]
    public async Task A_file_can_carry_any_seeded_status()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = (await (await client.PostAsJsonAsync("/api/folders", new { name = "Newsroom" }))
            .Content.ReadFromJsonAsync<FolderResponse>())!;
        var statuses = await client.GetFromJsonAsync<List<StatusResponse>>("/api/statuses");

        foreach (var status in statuses!)
        {
            var res = await client.PostAsJsonAsync($"/api/folders/{folder.Id}/files",
                new { name = $"Take {status.Code}", statusId = status.Id });
            res.StatusCode.Should().Be(HttpStatusCode.Created);
        }
    }

    // --- Groups & membership ---

    [Fact]
    public async Task Groups_list_includes_the_seeded_default_with_the_admin_member()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();

        var groups = await client.GetFromJsonAsync<List<GroupResponse>>("/api/groups");

        var seeded = groups!.Single(g => g.Id == SeedIds.DefaultGroup.Value);
        seeded.Name.Should().Be("Default");
        seeded.MemberIds.Should().Contain(SeedIds.AdminUser.Value);
    }

    [Fact]
    public async Task Create_group_then_membership_add_and_remove_are_idempotent()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var created = await client.PostAsJsonAsync("/api/groups", new { name = "Ban biên tập" });
        created.StatusCode.Should().Be(HttpStatusCode.Created);
        var group = (await created.Content.ReadFromJsonAsync<GroupResponse>())!;
        var admin = SeedIds.AdminUser.Value;

        (await client.PutAsync($"/api/groups/{group.Id}/members/{admin}", null))
            .StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await client.PutAsync($"/api/groups/{group.Id}/members/{admin}", null))
            .StatusCode.Should().Be(HttpStatusCode.NoContent); // idempotent

        var groups = await client.GetFromJsonAsync<List<GroupResponse>>("/api/groups");
        groups!.Single(g => g.Id == group.Id).MemberIds.Should().ContainSingle().Which.Should().Be(admin);

        (await client.DeleteAsync($"/api/groups/{group.Id}/members/{admin}"))
            .StatusCode.Should().Be(HttpStatusCode.NoContent);
        (await client.DeleteAsync($"/api/groups/{group.Id}/members/{admin}"))
            .StatusCode.Should().Be(HttpStatusCode.NoContent); // idempotent

        groups = await client.GetFromJsonAsync<List<GroupResponse>>("/api/groups");
        groups!.Single(g => g.Id == group.Id).MemberIds.Should().BeEmpty();
    }

    [Fact]
    public async Task Duplicate_group_name_returns_409_and_unknown_user_membership_404()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();

        var duplicate = await client.PostAsJsonAsync("/api/groups", new { name = "default" });
        duplicate.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await CodeOf(duplicate)).Should().Be("identity.group.duplicate_name");

        var unknownUser = await client.PutAsync(
            $"/api/groups/{SeedIds.DefaultGroup.Value}/members/{Guid.NewGuid()}", null);
        unknownUser.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await CodeOf(unknownUser)).Should().Be("identity.user.not_found");
    }
}
