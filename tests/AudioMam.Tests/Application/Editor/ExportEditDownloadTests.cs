using AudioMam.Application.Catalog;
using AudioMam.Application.Editor.ExportEditDownload;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Tests.Catalog;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Application.Editor;

/// <summary>
/// Feature 029 US1 (T005): the editor-export download handler transcodes a client-rendered PCM WAV
/// master to the chosen rendition by reusing the feature-019 <see cref="IAudioTranscoder"/>, and
/// derives a filesystem-safe, Unicode-preserving suggested filename. No stored file, no audit.
/// </summary>
public class ExportEditDownloadTests
{
    private static Stream Master() => new MemoryStream([1, 2, 3, 4]);

    [Theory]
    [InlineData(TranscodeFormat.Mp3, "audio/mpeg", "mp3")]
    [InlineData(TranscodeFormat.BroadcastWav, "audio/wav", "wav")]
    public async Task Transcodes_the_master_to_the_chosen_rendition(TranscodeFormat target, string contentType, string ext)
    {
        var transcoder = new FakeAudioTranscoder();
        var handler = new ExportEditDownloadHandler(transcoder);

        var dto = await handler.ExecuteAsync(new ExportEditDownloadCommand(Master(), "My Edit", target), CancellationToken.None);

        transcoder.LastTarget.Should().Be(target);
        dto.ContentType.Should().Be(contentType);
        dto.SuggestedFileName.Should().Be($"My Edit.{ext}");
    }

    [Fact]
    public async Task Preserves_vietnamese_and_strips_filesystem_hostile_characters()
    {
        var handler = new ExportEditDownloadHandler(new FakeAudioTranscoder());

        var dto = await handler.ExecuteAsync(
            new ExportEditDownloadCommand(Master(), "Bản thu/âm: nháp?", TranscodeFormat.Mp3), CancellationToken.None);

        dto.SuggestedFileName.Should().Be("Bản thu_âm_ nháp_.mp3"); // diacritics kept; / : ? → _
    }

    [Fact]
    public async Task Falls_back_to_a_default_name_when_blank()
    {
        var handler = new ExportEditDownloadHandler(new FakeAudioTranscoder());

        var dto = await handler.ExecuteAsync(new ExportEditDownloadCommand(Master(), "   ", TranscodeFormat.BroadcastWav), CancellationToken.None);

        dto.SuggestedFileName.Should().Be("export.wav");
    }

    [Fact]
    public async Task Surfaces_a_transcode_failure()
    {
        var handler = new ExportEditDownloadHandler(new FakeAudioTranscoder { FailNext = true });

        var act = () => handler.ExecuteAsync(new ExportEditDownloadCommand(Master(), "x", TranscodeFormat.Mp3), CancellationToken.None);

        await act.Should().ThrowAsync<TranscodeFailedException>();
    }
}
