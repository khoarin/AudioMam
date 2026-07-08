using AudioMam.Application.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;

namespace AudioMam.Tests.Catalog;

/// <summary>Deterministic <see cref="IAudioTranscoder"/> for HTTP contract tests — no ffmpeg. It
/// records the requested target and returns fixed bytes; <see cref="FailNext"/> forces the
/// <see cref="TranscodeFailedException"/> path (422).</summary>
public sealed class FakeAudioTranscoder : IAudioTranscoder
{
    public bool FailNext { get; set; }

    public TranscodeFormat? LastTarget { get; private set; }

    public Task<TranscodedAudio> TranscodeAsync(
        Stream source, MediaFormat sourceFormat, TranscodeFormat target, CancellationToken ct)
    {
        LastTarget = target;
        if (FailNext)
            throw new TranscodeFailedException("forced by test");

        var (contentType, extension) = target == TranscodeFormat.Mp3
            ? ("audio/mpeg", "mp3")
            : ("audio/wav", "wav");
        var bytes = new byte[] { 0x01, 0x02, 0x03, 0x04 };
        return Task.FromResult(new TranscodedAudio(new MemoryStream(bytes), contentType, extension));
    }
}

/// <summary>Deterministic <see cref="IWatchFolderExportStore"/> for contract tests — records the
/// written pair in memory instead of touching a real drop-folder; <see cref="FailAvailability"/>
/// forces the <see cref="ExportSinkUnavailableException"/> path (503).</summary>
public sealed class FakeWatchFolderExportStore : IWatchFolderExportStore
{
    public sealed record WrittenPair(string BaseName, string MediaExtension, byte[] Media, string Xml);

    public bool FailAvailability { get; set; }

    public List<WrittenPair> Written { get; } = [];

    public Task EnsureWritableAsync(CancellationToken ct)
    {
        if (FailAvailability)
            throw new ExportSinkUnavailableException("forced by test");
        return Task.CompletedTask;
    }

    public async Task WritePairAsync(
        string baseName, Stream media, string mediaExtension, string xml, CancellationToken ct)
    {
        using var buffer = new MemoryStream();
        await media.CopyToAsync(buffer, ct);
        Written.Add(new WrittenPair(baseName, mediaExtension, buffer.ToArray(), xml));
    }
}
