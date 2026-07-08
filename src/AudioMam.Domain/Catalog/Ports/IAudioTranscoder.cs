using AudioMam.Domain.Catalog.ValueObjects;

namespace AudioMam.Domain.Catalog.Ports;

/// <summary>The delivery rendition a transcode targets (feature 019, research §1).</summary>
public enum TranscodeFormat
{
    /// <summary>MP3 (constant bitrate, channels preserved) for the MP3 download (US1).</summary>
    Mp3,

    /// <summary>The canonical broadcast format — BWF, PCM WAV fallback — for watch-folder export (US2).</summary>
    BroadcastWav,
}

/// <summary>A produced rendition: a forward-only stream plus its content type and file extension
/// (without the dot). The caller owns and disposes <see cref="Content"/>.</summary>
public sealed record TranscodedAudio(Stream Content, string ContentType, string FileExtension);

/// <summary>
/// Port: transcode stored audio bytes to a delivery rendition (feature 019). Adapters read
/// <paramref name="source"/> from its current position and produce the target rendition; on a
/// decode/encode failure they throw the Application layer's transcode rejection. The encoder
/// (FFmpeg) lives only in the adapter, so Domain/Application stay tool-free (research §1).
/// </summary>
public interface IAudioTranscoder
{
    Task<TranscodedAudio> TranscodeAsync(
        Stream source, MediaFormat sourceFormat, TranscodeFormat target, CancellationToken ct);
}
