using AudioMam.Domain.Catalog.ValueObjects;

namespace AudioMam.Domain.Catalog.Ports;

/// <summary>Facts read from audio content at import (Sprint 9 FR-008): identified format,
/// technical properties, and — for BWF — the embedded bext Description (used as the default
/// title when the user supplies none).</summary>
public sealed record AudioFormatFacts(
    MediaFormat Format,
    long DurationMs,
    int SampleRateHz,
    short Channels,
    short? BitDepth,
    int? BitRateKbps,
    string? EmbeddedDescription);

/// <summary>
/// Port: identifies and reads an audio stream by CONTENT (the file extension is never
/// consulted — FR-008). Adapters throw the typed media rejections (unsupported format /
/// corrupt content) defined in the Application layer's media errors.
/// </summary>
public interface IAudioFormatReader
{
    /// <summary>Reads the stream from its current position (must be seekable — imports parse
    /// the staged file). Returns the facts, or throws unsupported/corrupt rejections.</summary>
    Task<AudioFormatFacts> ReadAsync(Stream content, CancellationToken ct);
}
