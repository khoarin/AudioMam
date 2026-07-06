using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Shell;

/// <summary>
/// End-to-end tests for the last-active pointer (US2 / FR-007 / FR-013): GET/PUT
/// /api/workspaces/ui-state, the not-found guard on foreign ids, and the database-level
/// ON DELETE SET NULL degradation when the referenced workspace disappears.
/// </summary>
public sealed class WorkspaceUiStateEndpointsTests : IClassFixture<WorkspacesApiFactory>, IAsyncLifetime
{
    private readonly WorkspacesApiFactory _factory;

    public WorkspaceUiStateEndpointsTests(WorkspacesApiFactory factory) => _factory = factory;

    Task IAsyncLifetime.InitializeAsync() => _factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private sealed record UiStateResponse(Guid? ActiveWorkspaceId, bool ActiveIsBuiltin);

    private static async Task<WorkspaceEndpointsTests.WorkspaceResponse> CreateAsync(HttpClient client, string name)
    {
        var res = await client.PostAsJsonAsync("/api/workspaces",
            new { name, snapshot = WorkspaceEndpointsTests.Snapshot() });
        res.StatusCode.Should().Be(HttpStatusCode.Created);
        return (await res.Content.ReadFromJsonAsync<WorkspaceEndpointsTests.WorkspaceResponse>())!;
    }

    [Fact]
    public async Task UiState_is_unset_for_a_fresh_user()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();

        var state = await client.GetFromJsonAsync<UiStateResponse>("/api/workspaces/ui-state");

        state!.ActiveWorkspaceId.Should().BeNull();
        state.ActiveIsBuiltin.Should().BeFalse();
    }

    [Fact]
    public async Task Put_records_a_workspace_as_last_active_and_get_round_trips_it()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var created = await CreateAsync(client, "Mix");

        var put = await client.PutAsJsonAsync("/api/workspaces/ui-state",
            new { activeWorkspaceId = created.Id, activeIsBuiltin = false });
        put.StatusCode.Should().Be(HttpStatusCode.NoContent);

        var state = await client.GetFromJsonAsync<UiStateResponse>("/api/workspaces/ui-state");
        state!.ActiveWorkspaceId.Should().Be(created.Id);
        state.ActiveIsBuiltin.Should().BeFalse();
    }

    [Fact]
    public async Task Put_records_the_builtin_default_as_the_explicit_choice()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();

        var put = await client.PutAsJsonAsync("/api/workspaces/ui-state",
            new { activeWorkspaceId = (Guid?)null, activeIsBuiltin = true });
        put.StatusCode.Should().Be(HttpStatusCode.NoContent);

        var state = await client.GetFromJsonAsync<UiStateResponse>("/api/workspaces/ui-state");
        state!.ActiveWorkspaceId.Should().BeNull();
        state.ActiveIsBuiltin.Should().BeTrue();
    }

    [Fact]
    public async Task Put_can_reset_the_pointer_back_to_unset()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var created = await CreateAsync(client, "Mix");
        await client.PutAsJsonAsync("/api/workspaces/ui-state",
            new { activeWorkspaceId = created.Id, activeIsBuiltin = false });

        await client.PutAsJsonAsync("/api/workspaces/ui-state",
            new { activeWorkspaceId = (Guid?)null, activeIsBuiltin = false });

        var state = await client.GetFromJsonAsync<UiStateResponse>("/api/workspaces/ui-state");
        state!.ActiveWorkspaceId.Should().BeNull();
        state.ActiveIsBuiltin.Should().BeFalse();
    }

    [Fact]
    public async Task Put_with_a_missing_workspace_id_returns_404()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();

        var put = await client.PutAsJsonAsync("/api/workspaces/ui-state",
            new { activeWorkspaceId = Guid.NewGuid(), activeIsBuiltin = false });

        put.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await WorkspaceEndpointsTests.CodeOf(put)).Should().Be("workspaces.not_found");
    }

    [Fact]
    public async Task Deleting_the_pointed_at_workspace_nulls_the_pointer_via_the_database()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var created = await CreateAsync(client, "Mix");
        await client.PutAsJsonAsync("/api/workspaces/ui-state",
            new { activeWorkspaceId = created.Id, activeIsBuiltin = false });

        // Deleted out-of-band ("from another session") — the FK's ON DELETE SET NULL degrades the
        // pointer with no application code involved.
        await _factory.DeleteWorkspaceRowAsync(created.Id);

        var state = await client.GetFromJsonAsync<UiStateResponse>("/api/workspaces/ui-state");
        state!.ActiveWorkspaceId.Should().BeNull();
    }
}
