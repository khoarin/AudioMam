using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using AudioMam.Domain.Catalog.Ports;
using FluentAssertions;
using Npgsql;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Feature 029 US1 (T006) — the editor-export download endpoint against the running API. The
/// client-rendered PCM WAV master is uploaded as multipart form-data (format + name first, then the
/// streamed master); the server transcodes it via the (faked) feature-019 transcoder and streams the
/// rendition back as an attachment. Editor-flag gated; not audited. Written first (Principle VIII).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class ExportEditEndpointTests(CatalogApiFactory factory) : IAsyncLifetime
{
    Task IAsyncLifetime.InitializeAsync() => factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private static MultipartFormDataContent Multipart(string? format, string? name, bool withMaster = true, string? editId = null)
    {
        var content = new MultipartFormDataContent();
        if (format is not null) content.Add(new StringContent(format), "format");
        if (name is not null) content.Add(new StringContent(name), "name");
        if (editId is not null) content.Add(new StringContent(editId), "editId"); // before master (endpoint acts on master)
        if (withMaster)
        {
            var master = new ByteArrayContent([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0]); // fake transcoder ignores content
            master.Headers.ContentType = new MediaTypeHeaderValue("audio/wav");
            content.Add(master, "master", "master.wav");
        }
        return content;
    }

    [Theory]
    [InlineData("mp3", "audio/mpeg", TranscodeFormat.Mp3)]
    [InlineData("bwf", "audio/wav", TranscodeFormat.BroadcastWav)]
    public async Task Transcodes_and_streams_the_rendition_as_an_attachment(string format, string contentType, TranscodeFormat expected)
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        factory.Transcoder.FailNext = false;

        var res = await client.PostAsync("/api/editor/exports/download", Multipart(format, "Bản dựng tối"));

        res.StatusCode.Should().Be(HttpStatusCode.OK);
        res.Content.Headers.ContentType!.MediaType.Should().Be(contentType);
        res.Content.Headers.ContentDisposition!.DispositionType.Should().Be("attachment");
        factory.Transcoder.LastTarget.Should().Be(expected);
    }

    [Fact]
    public async Task Rejects_a_request_missing_the_format_field()
    {
        var client = await factory.CreateAuthenticatedClientAsync();

        var res = await client.PostAsync("/api/editor/exports/download", Multipart(format: null, name: "x"));

        res.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Maps_a_transcode_failure_to_422()
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        factory.Transcoder.FailNext = true;

        var res = await client.PostAsync("/api/editor/exports/download", Multipart("mp3", "x"));

        res.StatusCode.Should().Be(HttpStatusCode.UnprocessableEntity);
        var code = JsonDocument.Parse(await res.Content.ReadAsStringAsync()).RootElement.GetProperty("code").GetString();
        code.Should().Be("catalog.media.transcode_failed");
        factory.Transcoder.FailNext = false;
    }

    // ---- Watch folder (US2) ----

    private static object Envelope() => new
    {
        version = 1,
        timeline = new { sampleRate = 48_000 },
        tracks = new[] { new { id = "track-0", index = 0, segments = Array.Empty<object>() } },
    };

    [Fact]
    public async Task Watch_folder_writes_a_unique_named_pair_and_returns_the_result()
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        factory.Transcoder.FailNext = false;
        factory.ExportStore.FailAvailability = false;
        factory.ExportStore.Written.Clear();

        var res = await client.PostAsync("/api/editor/exports/watch-folder", Multipart("bwf", "Bản dựng"));

        res.StatusCode.Should().Be(HttpStatusCode.OK);
        var body = JsonDocument.Parse(await res.Content.ReadAsStringAsync()).RootElement;
        body.GetProperty("format").GetString().Should().Be("bwf");
        body.GetProperty("exportedAs").GetString().Should().StartWith("Bản dựng-");
        factory.ExportStore.Written.Should().ContainSingle();
    }

    [Fact]
    public async Task Watch_folder_maps_an_unavailable_sink_to_503()
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        factory.ExportStore.FailAvailability = true;

        var res = await client.PostAsync("/api/editor/exports/watch-folder", Multipart("bwf", "x"));

        res.StatusCode.Should().Be(HttpStatusCode.ServiceUnavailable);
        JsonDocument.Parse(await res.Content.ReadAsStringAsync()).RootElement.GetProperty("code").GetString()
            .Should().Be("catalog.export.sink_unavailable");
        factory.ExportStore.FailAvailability = false;
    }

    [Fact]
    public async Task Watch_folder_audits_the_saved_edit_when_editId_is_owned()
    {
        var client = await factory.CreateAuthenticatedClientAsync();
        factory.ExportStore.FailAvailability = false;
        factory.ExportStore.Written.Clear();

        // Save an edit owned by the authenticated user, then export it to the watch folder.
        var created = await client.PostAsJsonAsync("/api/editor/edits", new { name = "Audited edit", document = Envelope() });
        created.EnsureSuccessStatusCode();
        var editId = JsonDocument.Parse(await created.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetString();

        var res = await client.PostAsync("/api/editor/exports/watch-folder", Multipart("mp3", "Audited edit", editId: editId));
        res.StatusCode.Should().Be(HttpStatusCode.OK);

        await using var conn = new NpgsqlConnection(factory.ConnectionString);
        await conn.OpenAsync();
        await using var cmd = new NpgsqlCommand(
            "SELECT COUNT(*) FROM editor.edit_history WHERE edit_id = @id AND kind = 'exported'", conn);
        cmd.Parameters.AddWithValue("id", Guid.Parse(editId!));
        var count = (long)(await cmd.ExecuteScalarAsync())!;
        count.Should().Be(1);
    }
}
