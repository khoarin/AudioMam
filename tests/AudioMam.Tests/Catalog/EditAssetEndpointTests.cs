using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Sprint 22 (feature 032, US2) T023 — the edit-asset endpoints' HTTP contract:
/// POST /api/editor/assets (multipart "master") ⇒ 201 with the stored facts; unreadable content
/// 400/422-class problem; GET /api/editor/assets/{id}/media streams the bytes back owner-scoped
/// (missing/foreign ⇒ 404); the Editor flag off hides the whole surface (404). An asset is NOT a
/// catalog file — creating one adds no row to catalog.files. Written first (Principle VIII);
/// exercises the standard PCM sample (Principle II).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class EditAssetEndpointTests : IAsyncLifetime
{
    private readonly CatalogApiFactory _factory;

    public EditAssetEndpointTests(CatalogApiFactory factory) => _factory = factory;

    Task IAsyncLifetime.InitializeAsync() => _factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private sealed record AssetResponse(
        Guid Id, long DurationMs, int SampleRateHz, int Channels, int? BitDepth, long SizeBytes);

    private static string SamplePath(string name) =>
        Path.Combine(AppContext.BaseDirectory, "TestData", "samples", name);

    private static MultipartFormDataContent Master(byte[] bytes)
    {
        var content = new MultipartFormDataContent();
        content.Add(new ByteArrayContent(bytes), "master", "bounce.wav");
        return content;
    }

    private static Task<HttpResponseMessage> UploadAsync(HttpClient client, byte[] bytes) =>
        client.PostAsync("/api/editor/assets", Master(bytes));

    [Fact]
    public async Task Uploading_a_master_stores_an_asset_and_returns_its_facts()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var bytes = await File.ReadAllBytesAsync(SamplePath("sample-pcm.wav"));

        var res = await UploadAsync(client, bytes);

        res.StatusCode.Should().Be(HttpStatusCode.Created);
        var asset = (await res.Content.ReadFromJsonAsync<AssetResponse>())!;
        asset.Id.Should().NotBeEmpty();
        asset.SampleRateHz.Should().BeGreaterThan(0);
        asset.Channels.Should().BeGreaterThan(0);
        asset.SizeBytes.Should().Be(bytes.LongLength);
    }

    [Fact]
    public async Task The_stored_asset_streams_back_byte_identical()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var bytes = await File.ReadAllBytesAsync(SamplePath("sample-pcm.wav"));
        var created = (await (await UploadAsync(client, bytes)).Content.ReadFromJsonAsync<AssetResponse>())!;

        var res = await client.GetAsync($"/api/editor/assets/{created.Id}/media");

        res.StatusCode.Should().Be(HttpStatusCode.OK);
        res.Content.Headers.ContentType!.MediaType.Should().Be("audio/wav");
        (await res.Content.ReadAsByteArrayAsync()).Should().Equal(bytes);
    }

    [Fact]
    public async Task An_asset_is_not_a_catalog_file()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var bytes = await File.ReadAllBytesAsync(SamplePath("sample-pcm.wav"));
        (await UploadAsync(client, bytes)).StatusCode.Should().Be(HttpStatusCode.Created);

        // The catalog search surface never sees it — nothing was created under catalog.files.
        var search = await client.GetAsync("/api/search?q=bounce");
        search.StatusCode.Should().Be(HttpStatusCode.OK);
        (await search.Content.ReadAsStringAsync()).Should().NotContain("bounce");
    }

    [Fact]
    public async Task An_unreadable_master_is_refused()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var res = await UploadAsync(client, [1, 2, 3, 4]);
        ((int)res.StatusCode).Should().BeGreaterThanOrEqualTo(400).And.BeLessThan(500);
    }

    [Fact]
    public async Task A_missing_asset_id_reads_as_not_found()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var res = await client.GetAsync($"/api/editor/assets/{Guid.NewGuid()}/media");
        res.StatusCode.Should().Be(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task The_Editor_flag_off_hides_the_asset_surface()
    {
        await using var flagOff = _factory.WithWebHostBuilder(builder =>
            builder.ConfigureAppConfiguration((_, cfg) =>
                cfg.AddInMemoryCollection(new Dictionary<string, string?> { ["FeatureManagement:Editor"] = "false" })));
        var client = flagOff.CreateClient();
        var login = await client.PostAsJsonAsync("/api/auth/login",
            new { username = CatalogApiFactory.Username, password = CatalogApiFactory.Password });
        login.EnsureSuccessStatusCode();

        (await UploadAsync(client, [0])).StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await client.GetAsync($"/api/editor/assets/{Guid.NewGuid()}/media")).StatusCode.Should().Be(HttpStatusCode.NotFound);
    }
}
