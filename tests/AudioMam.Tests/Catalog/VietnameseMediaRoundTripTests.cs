using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Sprint 9 T049 (polish) — SC-007: Vietnamese diacritics round-trip end to end through the
/// media pipeline: an OS file name with diacritics survives import (as entry name and
/// sourceFileName), the BWF bext title arrives intact, the entry lands in the correct
/// vi-collated position among live entries, and the original bytes stream back unchanged.
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class VietnameseMediaRoundTripTests : IAsyncLifetime
{
    private readonly CatalogApiFactory _factory;

    public VietnameseMediaRoundTripTests(CatalogApiFactory factory) => _factory = factory;

    Task IAsyncLifetime.InitializeAsync() => _factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private sealed record MediaResponse(string Format, string SourceFileName);
    private sealed record FileResponse(Guid Id, string Name, string? Title, MediaResponse? Media);
    private sealed record FolderResponse(Guid Id);
    private sealed record ContentsResponse(List<FolderResponse> Folders, List<FileResponse> Files);

    private static string SamplePath(string name) =>
        Path.Combine(AppContext.BaseDirectory, "TestData", "samples", name);

    [Fact]
    public async Task Vietnamese_named_bwf_round_trips_through_import_browse_and_streaming()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = (await (await client.PostAsJsonAsync("/api/folders", new { name = "Kho lưu trữ" }))
            .Content.ReadFromJsonAsync<FolderResponse>())!;

        // Surrounding live entries so the vi-collated position is observable (đ sorts after d).
        foreach (var name in new[] { "dương cầm", "đàn tranh" })
            (await client.PostAsJsonAsync($"/api/folders/{folder.Id}/files", new { name }))
                .StatusCode.Should().Be(HttpStatusCode.Created);

        const string sourceName = "Bản tin thời sự – sáng thứ Hai.wav";
        var bytes = await File.ReadAllBytesAsync(SamplePath("sample-bwf.wav"));
        var upload = new MultipartFormDataContent { { new ByteArrayContent(bytes), "file", sourceName } };
        var import = await client.PostAsync($"/api/folders/{folder.Id}/files/import", upload);
        import.StatusCode.Should().Be(HttpStatusCode.Created);
        var imported = (await import.Content.ReadFromJsonAsync<FileResponse>())!;

        // 1. Name and source name survive verbatim; the bext title arrives intact.
        imported.Name.Should().Be(sourceName);
        imported.Media!.SourceFileName.Should().Be(sourceName);
        imported.Title.Should().Be("Mẫu âm thanh BWF – Đài phát thanh Việt Nam");

        // 2. Correct vi-collated position: Bản tin… < dương cầm < đàn tranh.
        var contents = await client.GetFromJsonAsync<ContentsResponse>($"/api/folders/{folder.Id}/contents");
        contents!.Files.Select(f => f.Name).Should().Equal(sourceName, "dương cầm", "đàn tranh");

        // 3. The stored original streams back byte-for-byte.
        var stream = await client.GetAsync($"/api/files/{imported.Id}/media");
        stream.StatusCode.Should().Be(HttpStatusCode.OK);
        (await stream.Content.ReadAsByteArrayAsync()).Should().Equal(bytes);
    }

    /// <summary>Sprint 11 (feature 018, T036 / SC-001): the AM fields and the history detail
    /// values survive save → read → history end to end with diacritics intact — including the
    /// import's own <c>created</c> entry.</summary>
    [Fact]
    public async Task Vietnamese_AM_fields_and_history_detail_round_trip_end_to_end()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = (await (await client.PostAsJsonAsync("/api/folders", new { name = "Kho lưu trữ" }))
            .Content.ReadFromJsonAsync<FolderResponse>())!;
        var bytes = await File.ReadAllBytesAsync(SamplePath("sample-bwf.wav"));
        var upload = new MultipartFormDataContent { { new ByteArrayContent(bytes), "file", "Bản tin.wav" } };
        var import = await client.PostAsync($"/api/folders/{folder.Id}/files/import", upload);
        var fileId = (await import.Content.ReadFromJsonAsync<FileResponse>())!.Id;

        var save = await client.PatchAsJsonAsync($"/api/files/{fileId}/metadata", new
        {
            title = "Bản tin buổi sáng",
            groupId = "11111111-1111-1111-1111-111111111111",
            categoryId = "22222222-2222-2222-2222-222222222222",
            description = "Phóng sự về lễ hội đền Hùng",
            author = "Nguyễn Văn Ánh",
            keywords = new[] { "thời sự", "lễ hội" },
        });
        save.StatusCode.Should().Be(HttpStatusCode.OK);

        // AM fields read back verbatim.
        var loaded = (await client.GetFromJsonAsync<Dictionary<string, object>>($"/api/files/{fileId}"))!;
        loaded["description"]!.ToString().Should().Be("Phóng sự về lễ hội đền Hùng");
        loaded["author"]!.ToString().Should().Be("Nguyễn Văn Ánh");

        // History carries the diacritic values inside its detail — and the import recorded its
        // own creation.
        var history = await client.GetStringAsync($"/api/files/{fileId}/history");
        history.Should().Contain("Bản tin buổi sáng");
        history.Should().Contain("lễ hội");
        history.Should().Contain("\"created\"");
    }
}
