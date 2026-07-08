using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AudioMam.Infrastructure.Persistence;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Sprint 11 US2 contract tests (feature 018): the manual status change
/// (<c>POST /api/files/{id}/status</c>, free-form per clarification) and the protected-status
/// trash constraint deferred from Sprint 10 (OnAir blocks <c>DELETE /api/files/{id}</c>).
/// Written RED before the endpoint exists (Principle VIII).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class ProtectedStatusTrashTests(CatalogApiFactory factory) : IAsyncLifetime
{
    Task IAsyncLifetime.InitializeAsync() => factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private static async Task<Guid> CreateFolderAsync(HttpClient client, string name)
    {
        var response = await client.PostAsJsonAsync("/api/folders", new { name });
        response.EnsureSuccessStatusCode();
        return Guid.Parse((await response.Content.ReadFromJsonAsync<Dictionary<string, object>>())!["id"].ToString()!);
    }

    private static async Task<Guid> CreateFileAsync(HttpClient client, Guid folderId, string name)
    {
        var response = await client.PostAsJsonAsync($"/api/folders/{folderId}/files", new { name });
        response.EnsureSuccessStatusCode();
        return Guid.Parse((await response.Content.ReadFromJsonAsync<Dictionary<string, object>>())!["id"].ToString()!);
    }

    private static async Task<string> ProblemCodeAsync(HttpResponseMessage response)
        => (await response.Content.ReadFromJsonAsync<Dictionary<string, object>>())!["code"].ToString()!;

    private static async Task<HttpResponseMessage> ChangeStatusAsync(HttpClient client, Guid fileId, Guid statusId)
        => await client.PostAsJsonAsync($"/api/files/{fileId}/status", new { statusId });

    [Fact]
    public async Task Status_changes_are_free_form_and_persist()
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        var folderId = await CreateFolderAsync(client, "Kho A");
        var fileId = await CreateFileAsync(client, folderId, "status.wav");

        // Forward…
        var toReady = await ChangeStatusAsync(client, fileId, SeedIds.StatusReady.Value);
        toReady.StatusCode.Should().Be(HttpStatusCode.OK);
        // …skip ahead, and back again — free-form transitions (clarified).
        (await ChangeStatusAsync(client, fileId, SeedIds.StatusArchived.Value)).EnsureSuccessStatusCode();
        (await ChangeStatusAsync(client, fileId, SeedIds.StatusNew.Value)).EnsureSuccessStatusCode();

        var body = JsonDocument.Parse(await client.GetStringAsync($"/api/files/{fileId}")).RootElement;
        body.GetProperty("statusId").GetGuid().Should().Be(SeedIds.StatusNew.Value);
    }

    [Fact]
    public async Task Unknown_status_and_trashed_file_are_refused()
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        var folderId = await CreateFolderAsync(client, "Kho A");
        var fileId = await CreateFileAsync(client, folderId, "refuse.wav");

        var unknown = await ChangeStatusAsync(client, fileId, Guid.NewGuid());
        unknown.StatusCode.Should().Be(HttpStatusCode.UnprocessableEntity);
        (await ProblemCodeAsync(unknown)).Should().Be("catalog.reference.unknown");

        (await client.DeleteAsync($"/api/files/{fileId}")).EnsureSuccessStatusCode();
        var trashed = await ChangeStatusAsync(client, fileId, SeedIds.StatusReady.Value);
        trashed.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await ProblemCodeAsync(trashed)).Should().Be("catalog.file.trashed");
    }

    [Fact]
    public async Task OnAir_blocks_trash_until_the_status_moves_on()
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        var folderId = await CreateFolderAsync(client, "Kho A");
        var fileId = await CreateFileAsync(client, folderId, "onair.wav");
        (await ChangeStatusAsync(client, fileId, SeedIds.StatusOnAir.Value)).EnsureSuccessStatusCode();

        var refused = await client.DeleteAsync($"/api/files/{fileId}");
        refused.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await ProblemCodeAsync(refused)).Should().Be("catalog.file.status_protected");

        // The file stays live; move it on (free-form) and the trash succeeds.
        (await ChangeStatusAsync(client, fileId, SeedIds.StatusArchived.Value)).EnsureSuccessStatusCode();
        (await client.DeleteAsync($"/api/files/{fileId}")).StatusCode.Should().Be(HttpStatusCode.NoContent);
    }

    [Fact]
    public async Task Statuses_listing_exposes_the_protected_flag()
    {
        var client = await factory.CreateAuthenticatedClientAsync();

        var statuses = JsonDocument.Parse(await client.GetStringAsync("/api/statuses")).RootElement;

        var onAir = statuses.EnumerateArray()
            .Single(status => status.GetProperty("id").GetGuid() == SeedIds.StatusOnAir.Value);
        onAir.GetProperty("isProtected").GetBoolean().Should().BeTrue();
        statuses.EnumerateArray()
            .Count(status => status.GetProperty("isProtected").GetBoolean()).Should().Be(1);
    }

    [Fact]
    public async Task Status_endpoint_is_hidden_while_the_Metadata_flag_is_off()
    {
        using var flagOff = factory.WithWebHostBuilder(builder =>
            builder.ConfigureAppConfiguration((_, cfg) => cfg.AddInMemoryCollection(
                new Dictionary<string, string?> { ["FeatureManagement:Metadata"] = "false" })));
        var client = flagOff.CreateClient();
        var login = await client.PostAsJsonAsync("/api/auth/login",
            new { username = CatalogApiFactory.Username, password = CatalogApiFactory.Password });
        login.EnsureSuccessStatusCode();
        var folderId = await CreateFolderAsync(client, "Kho A");
        var fileId = await CreateFileAsync(client, folderId, "flag.wav");

        (await ChangeStatusAsync(client, fileId, SeedIds.StatusReady.Value))
            .StatusCode.Should().Be(HttpStatusCode.NotFound);
    }
}
