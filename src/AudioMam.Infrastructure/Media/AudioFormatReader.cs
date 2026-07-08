using AudioMam.Application.Catalog;
using AudioMam.Domain.Catalog.Ports;

namespace AudioMam.Infrastructure.Media;

/// <summary>
/// The <see cref="IAudioFormatReader"/> adapter: content-based probing across the clarified
/// codec scope — RIFF/WAVE (PCM WAV / BWF) first, then MPEG-1 Layer II. Neither recognizing the
/// content ⇒ unsupported (FR-007/FR-008; the file extension is never consulted).
/// </summary>
public sealed class AudioFormatReader : IAudioFormatReader
{
    private readonly RiffWaveFormatReader _riff = new();
    private readonly Mpeg1Layer2FormatReader _mpeg = new();

    public async Task<AudioFormatFacts> ReadAsync(Stream content, CancellationToken ct)
        => await _riff.TryReadAsync(content, ct)
           ?? await _mpeg.TryReadAsync(content, ct)
           ?? throw new UnsupportedMediaFormatException();
}
