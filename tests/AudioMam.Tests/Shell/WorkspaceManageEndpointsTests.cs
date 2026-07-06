using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Shell;

/// <summary>
/// End-to-end tests for workspace management (US3 / FR-006): rename via PUT, delete, and moving the
/// single per-user default marker.
/// </summary>
public sealed class WorkspaceManageEndpointsTests : IClassFixture<WorkspacesApiFactory>, IAsyncLifetime
{
    private readonly WorkspacesApiFactory _factory;

    public WorkspaceManageEndpointsTests(WorkspacesApiFactory factory) => _factory = factory;

    Task IAsyncLifetime.InitializeAsync() => _factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private static async Task<WorkspaceEndpointsTests.WorkspaceResponse> CreateAsync(HttpClient client, string name)
    {
        var res = await client.PostAsJsonAsync("/api/workspaces",
            new { name, snapshot = WorkspaceEndpointsTests.Snapshot() });
        res.StatusCode.Should().Be(HttpStatusCode.Created);
        return (await res.Content.ReadFromJsonAsync<WorkspaceEndpointsTests.WorkspaceResponse>())!;
    }

    // --- Rename (rides PUT /{id}) ---

    [Fact]
    public async Task Rename_keeps_the_snapshot_and_accepts_vietnamese_names()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var created = await CreateAsync(client, "Mix 2");

        var res = await client.PutAsJsonAsync($"/api/workspaces/{created.Id}", new { name = "Phát sóng" });

        res.StatusCode.Should().Be(HttpStatusCode.OK);
        var renamed = await res.Content.ReadFromJsonAsync<WorkspaceEndpointsTests.WorkspaceResponse>();
        renamed!.Name.Should().Be("Phát sóng");
        renamed.Snapshot.Version.Should().Be(1); // arrangement unchanged
    }

    [Fact]
    public async Task Rename_to_an_existing_name_returns_409()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        await CreateAsync(client, "Mix");
        var other = await CreateAsync(client, "Edit");

        var res = await client.PutAsJsonAsync($"/api/workspaces/{other.Id}", new { name = "MIX" });

        res.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await WorkspaceEndpointsTests.CodeOf(res)).Should().Be("workspaces.duplicate_name");
    }

    [Fact]
    public async Task Rename_keeping_your_own_name_is_not_a_conflict()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var created = await CreateAsync(client, "Mix");

        var res = await client.PutAsJsonAsync($"/api/workspaces/{created.Id}",
            new { name = "Mix", snapshot = WorkspaceEndpointsTests.Snapshot("updated") });

        res.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    // --- Delete ---

    [Fact]
    public async Task Delete_removes_the_workspace_then_404s()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var created = await CreateAsync(client, "Mix");

        (await client.DeleteAsync($"/api/workspaces/{created.Id}")).StatusCode
            .Should().Be(HttpStatusCode.NoContent);
        (await client.DeleteAsync($"/api/workspaces/{created.Id}")).StatusCode
            .Should().Be(HttpStatusCode.NotFound);
        (await client.GetAsync($"/api/workspaces/{created.Id}")).StatusCode
            .Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Delete_nulls_the_ui_state_pointer()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var created = await CreateAsync(client, "Mix");
        await client.PutAsJsonAsync("/api/workspaces/ui-state",
            new { activeWorkspaceId = created.Id, activeIsBuiltin = false });

        await client.DeleteAsync($"/api/workspaces/{created.Id}");

        var state = await client.GetFromJsonAsync<Dictionary<string, object?>>("/api/workspaces/ui-state");
        state!["activeWorkspaceId"].Should().BeNull();
    }

    // --- Set default ---

    [Fact]
    public async Task SetDefault_moves_the_single_marker_between_workspaces()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var first = await CreateAsync(client, "Mix");
        var second = await CreateAsync(client, "Edit");

        var res = await client.PutAsync($"/api/workspaces/{first.Id}/default", content: null);
        res.StatusCode.Should().Be(HttpStatusCode.OK);
        (await res.Content.ReadFromJsonAsync<WorkspaceEndpointsTests.WorkspaceSummaryResponse>())!
            .IsDefault.Should().BeTrue();

        // Moving the marker clears the previous holder (assert via the list).
        await client.PutAsync($"/api/workspaces/{second.Id}/default", content: null);
        var list = await client.GetFromJsonAsync<List<WorkspaceEndpointsTests.WorkspaceSummaryResponse>>(
            "/api/workspaces");
        list!.Single(w => w.IsDefault).Id.Should().Be(second.Id);
    }

    [Fact]
    public async Task SetDefault_on_a_missing_workspace_returns_404()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();

        var res = await client.PutAsync($"/api/workspaces/{Guid.NewGuid()}/default", content: null);

        res.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await WorkspaceEndpointsTests.CodeOf(res)).Should().Be("workspaces.not_found");
    }
}
