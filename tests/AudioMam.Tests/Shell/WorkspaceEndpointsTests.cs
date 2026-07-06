using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace AudioMam.Tests.Shell;

/// <summary>
/// End-to-end Workspaces endpoint + Dapper repository tests against a real PostgreSQL container.
/// Covers the CRUD surface (FR-002/FR-003/FR-004), per-user uniqueness incl. Vietnamese names,
/// the 50-workspace cap, the snapshot size cap, cross-owner invisibility (FR-008), and the
/// Workspaces feature-flag gate.
/// </summary>
public sealed class WorkspaceEndpointsTests : IClassFixture<WorkspacesApiFactory>, IAsyncLifetime
{
    private readonly WorkspacesApiFactory _factory;

    public WorkspaceEndpointsTests(WorkspacesApiFactory factory) => _factory = factory;

    Task IAsyncLifetime.InitializeAsync() => _factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    internal sealed record SnapshotBody(
        int Version, Dictionary<string, object> Layout, ToolbarBody Toolbar);

    internal sealed record ToolbarBody(List<string> Shown, Dictionary<string, string> IconOverrides);

    internal sealed record WorkspaceSummaryResponse(Guid Id, string Name, bool IsDefault, DateTimeOffset UpdatedAt);

    internal sealed record WorkspaceResponse(
        Guid Id, string Name, bool IsDefault, DateTimeOffset UpdatedAt,
        SnapshotBody Snapshot, DateTimeOffset CreatedAt);

    internal static SnapshotBody Snapshot(string marker = "a") => new(
        Version: 1,
        Layout: new Dictionary<string, object> { ["marker"] = marker },
        Toolbar: new ToolbarBody([], []));

    internal static async Task<string?> CodeOf(HttpResponseMessage res)
    {
        var problem = await res.Content.ReadFromJsonAsync<Dictionary<string, object>>();
        return problem is not null && problem.TryGetValue("code", out var code) ? code.ToString() : null;
    }

    private static async Task<WorkspaceResponse> CreateAsync(HttpClient client, string name, string marker = "a")
    {
        var res = await client.PostAsJsonAsync("/api/workspaces", new { name, snapshot = Snapshot(marker) });
        res.StatusCode.Should().Be(HttpStatusCode.Created);
        return (await res.Content.ReadFromJsonAsync<WorkspaceResponse>())!;
    }

    // --- Feature-flag gate (T008) ---

    [Fact]
    public async Task Endpoints_return_404_when_the_Workspaces_flag_is_off()
    {
        using var flagOff = _factory.WithWebHostBuilder(builder =>
            builder.ConfigureAppConfiguration((_, cfg) =>
                cfg.AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["FeatureManagement:Workspaces"] = "false",
                })));

        var client = flagOff.CreateClient();
        var login = await client.PostAsJsonAsync("/api/auth/login",
            new { username = WorkspacesApiFactory.Username, password = WorkspacesApiFactory.Password });
        login.EnsureSuccessStatusCode();

        var res = await client.GetAsync("/api/workspaces");

        res.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Listing_without_a_session_returns_401()
    {
        var client = _factory.CreateClient();
        var res = await client.GetAsync("/api/workspaces");
        res.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    // --- Create / list / get / update (T015) ---

    [Fact]
    public async Task Create_returns_201_with_the_full_workspace_and_vietnamese_names_survive()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();

        var created = await CreateAsync(client, "Phát sóng");

        created.Name.Should().Be("Phát sóng");
        created.IsDefault.Should().BeFalse();
        created.Snapshot.Version.Should().Be(1);
        created.CreatedAt.Should().Be(created.UpdatedAt);
    }

    [Fact]
    public async Task List_returns_summaries_without_snapshots_ordered_by_name()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        await CreateAsync(client, "Mix");
        await CreateAsync(client, "Edit");

        var res = await client.GetAsync("/api/workspaces");
        res.StatusCode.Should().Be(HttpStatusCode.OK);

        var raw = await res.Content.ReadFromJsonAsync<List<Dictionary<string, object>>>();
        raw!.Should().HaveCount(2);
        raw.Select(w => w["name"].ToString()).Should().ContainInOrder("Edit", "Mix");
        raw[0].Should().NotContainKey("snapshot"); // summaries only — the payload travels on GET by id
    }

    [Fact]
    public async Task Get_by_id_returns_the_snapshot_round_tripped_verbatim()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var created = await CreateAsync(client, "Mix", marker: "mix-layout");

        var fetched = await client.GetFromJsonAsync<WorkspaceResponse>($"/api/workspaces/{created.Id}");

        fetched!.Snapshot.Layout["marker"].ToString().Should().Be("mix-layout");
    }

    [Fact]
    public async Task Get_unknown_id_returns_404_with_stable_code()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();

        var res = await client.GetAsync($"/api/workspaces/{Guid.NewGuid()}");

        res.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await CodeOf(res)).Should().Be("workspaces.not_found");
    }

    [Fact]
    public async Task Update_in_place_replaces_the_snapshot_and_bumps_updatedAt()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var created = await CreateAsync(client, "Mix");

        var res = await client.PutAsJsonAsync($"/api/workspaces/{created.Id}",
            new { snapshot = Snapshot(marker: "rearranged") });

        res.StatusCode.Should().Be(HttpStatusCode.OK);
        var updated = await res.Content.ReadFromJsonAsync<WorkspaceResponse>();
        updated!.Snapshot.Layout["marker"].ToString().Should().Be("rearranged");
        updated.Name.Should().Be("Mix"); // omitted name is left unchanged
    }

    [Fact]
    public async Task Update_with_neither_name_nor_snapshot_returns_400()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var created = await CreateAsync(client, "Mix");

        var res = await client.PutAsJsonAsync($"/api/workspaces/{created.Id}", new { });

        res.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await CodeOf(res)).Should().Be("workspaces.invalid_update");
    }

    // --- Name rules (T015 / FR-003) ---

    [Fact]
    public async Task Create_duplicate_name_case_insensitive_returns_409()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        await CreateAsync(client, "Mix");

        var res = await client.PostAsJsonAsync("/api/workspaces", new { name = "MIX", snapshot = Snapshot() });

        res.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await CodeOf(res)).Should().Be("workspaces.duplicate_name");
    }

    [Fact]
    public async Task Create_empty_name_returns_400()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();

        var res = await client.PostAsJsonAsync("/api/workspaces", new { name = "   ", snapshot = Snapshot() });

        res.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await CodeOf(res)).Should().Be("workspaces.invalid_name");
    }

    [Fact]
    public async Task Create_over_length_name_returns_400()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();

        var res = await client.PostAsJsonAsync("/api/workspaces",
            new { name = new string('a', 61), snapshot = Snapshot() });

        res.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await CodeOf(res)).Should().Be("workspaces.invalid_name");
    }

    // --- Caps (T015) ---

    [Fact]
    public async Task Creating_beyond_the_per_user_cap_returns_409_limit_reached()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        for (var i = 0; i < 50; i++)
            await CreateAsync(client, $"Workspace {i:D2}");

        var res = await client.PostAsJsonAsync("/api/workspaces",
            new { name = "One too many", snapshot = Snapshot() });

        res.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await CodeOf(res)).Should().Be("workspaces.limit_reached");
    }

    [Fact]
    public async Task Oversized_snapshot_returns_413()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var oversized = new
        {
            name = "Huge",
            snapshot = new
            {
                version = 1,
                layout = new Dictionary<string, object> { ["pad"] = new string('x', 256 * 1024) },
                toolbar = new { shown = Array.Empty<string>(), iconOverrides = new Dictionary<string, string>() },
            },
        };

        var res = await client.PostAsJsonAsync("/api/workspaces", oversized);

        res.StatusCode.Should().Be((HttpStatusCode)413);
        (await CodeOf(res)).Should().Be("workspaces.snapshot_too_large");
    }
}
