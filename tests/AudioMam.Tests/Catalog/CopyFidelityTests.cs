using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Sprint 10 T042 (US4) — copy fidelity against the standard sample set (constitution Principle II,
/// spec SC-002): a full copy of each imported sample must stream back byte-identically to its
/// source, proving the copy previews exactly like the original. Written RED before the copy blob
/// duplication exists (Principle VIII).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class CopyFidelityTests : IAsyncLifetime
{
    private readonly CatalogApiFactory _factory;

    public CopyFidelityTests(CatalogApiFactory factory) => _factory = factory;

    Task IAsyncLifetime.InitializeAsync() => _factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private static string SamplePath(string name) =>
        Path.Combine(AppContext.BaseDirectory, "TestData", "samples", name);

    private static bool SampleExists(string name) => File.Exists(SamplePath(name));

    [Theory]
    [InlineData("sample-pcm.wav")]
    [InlineData("sample-bwf.wav")]
    [InlineData("sample-mp2.mp2")]
    public async Task Full_copy_of_a_sample_streams_back_byte_identically(string sample)
    {
        if (!SampleExists(sample))
            return; // sample set optional locally; CI regenerates via generate-samples.ps1

        var client = await _factory.CreateAuthenticatedClientAsync();
        var source = await CreateFolderAsync(client, "Source");
        var target = await CreateFolderAsync(client, "Target");

        // Import the sample into the source folder.
        using var upload = new MultipartFormDataContent
        {
            { new ByteArrayContent(await File.ReadAllBytesAsync(SamplePath(sample))), "file", sample },
        };
        var import = await client.PostAsync($"/api/folders/{source}/files/import", upload);
        import.StatusCode.Should().Be(HttpStatusCode.Created);
        var sourceId = (await import.Content.ReadFromJsonAsync<Dictionary<string, object>>())!["id"].ToString();

        // Full-copy it to the target folder.
        var copy = await client.PostAsJsonAsync($"/api/files/{sourceId}/copy",
            new { targetFolderId = target, mode = "full" });
        copy.StatusCode.Should().Be(HttpStatusCode.Created);
        var copyId = (await copy.Content.ReadFromJsonAsync<Dictionary<string, object>>())!["id"].ToString();

        // The copy's media streams identically to the source's.
        var sourceBytes = await client.GetByteArrayAsync($"/api/files/{sourceId}/media");
        var copyBytes = await client.GetByteArrayAsync($"/api/files/{copyId}/media");

        Convert.ToHexString(SHA256.HashData(copyBytes))
            .Should().Be(Convert.ToHexString(SHA256.HashData(sourceBytes)),
                "a full copy is a byte-identical independent duplicate (SC-002)");
    }

    private static async Task<Guid> CreateFolderAsync(HttpClient client, string name)
    {
        var response = await client.PostAsJsonAsync("/api/folders", new { name });
        response.EnsureSuccessStatusCode();
        return Guid.Parse((await response.Content.ReadFromJsonAsync<Dictionary<string, object>>())!["id"].ToString()!);
    }
}
