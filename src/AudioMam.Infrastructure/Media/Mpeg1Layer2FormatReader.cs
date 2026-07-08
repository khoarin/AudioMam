using AudioMam.Application.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;

namespace AudioMam.Infrastructure.Media;

/// <summary>
/// Hand-written MPEG audio frame-header reader (Sprint 9, research §3). Locates the first frame
/// sync in the leading window, requires MPEG-1 Layer II (other MPEG flavors are recognized but
/// rejected as unsupported — clarified codec scope), reads bitrate/sample-rate/channel-mode from
/// the header tables, verifies the next frame lands on another sync (guards false positives),
/// and estimates duration from the CBR byte rate (the broadcast norm; VBR MP2 is effectively
/// nonexistent). Returns null when no MPEG sync exists at all.
/// </summary>
public sealed class Mpeg1Layer2FormatReader
{
    private const int SyncScanWindow = 64 * 1024;

    // MPEG-1 Layer II bitrate table (kbps), index 1–14; 0 = free, 15 = invalid.
    private static readonly int[] BitrateKbps =
        [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384];

    private static readonly int[] SampleRates = [44_100, 48_000, 32_000];

    public async Task<AudioFormatFacts?> TryReadAsync(Stream content, CancellationToken ct)
    {
        content.Position = 0;
        var window = new byte[Math.Min(SyncScanWindow, content.Length)];
        var read = 0;
        while (read < window.Length)
        {
            var n = await content.ReadAsync(window.AsMemory(read), ct);
            if (n == 0) break;
            read += n;
        }

        for (var i = 0; i + 4 <= read; i++)
        {
            if (window[i] != 0xFF || (window[i + 1] & 0xE0) != 0xE0) continue;

            var versionBits = (window[i + 1] >> 3) & 0b11;   // 3 = MPEG-1
            var layerBits = (window[i + 1] >> 1) & 0b11;     // 2 = Layer II
            var bitrateIndex = (window[i + 2] >> 4) & 0b1111;
            var rateIndex = (window[i + 2] >> 2) & 0b11;
            var padding = (window[i + 2] >> 1) & 0b1;
            var channelMode = (window[i + 3] >> 6) & 0b11;   // 3 = mono

            if (bitrateIndex is 0 or 15 || rateIndex == 3) continue; // not a plausible frame

            if (versionBits != 0b11 || layerBits != 0b10)
                throw new UnsupportedMediaFormatException(); // MPEG family, but not MPEG-1 Layer II

            var bitrate = BitrateKbps[bitrateIndex];
            var sampleRate = SampleRates[rateIndex];
            var frameLength = 144 * bitrate * 1000 / sampleRate + padding;

            // The next frame must start on a sync word too (or the stream ends exactly there).
            var next = (long)i + frameLength;
            var nextIsEnd = next + 2 > content.Length;
            if (!nextIsEnd)
            {
                var nextHeader = new byte[2];
                content.Position = next;
                if (await content.ReadAsync(nextHeader.AsMemory(0, 2), ct) == 2
                    && (nextHeader[0] != 0xFF || (nextHeader[1] & 0xE0) != 0xE0))
                    continue; // false sync — keep scanning
            }

            var audioBytes = content.Length - i;
            return new AudioFormatFacts(
                MediaFormat.Mpeg1Layer2,
                DurationMs: audioBytes * 8 / bitrate, // bytes*8 bits ÷ (kbps) = ms
                SampleRateHz: sampleRate,
                Channels: (short)(channelMode == 0b11 ? 1 : 2),
                BitDepth: null,
                BitRateKbps: bitrate,
                EmbeddedDescription: null);
        }

        return null;
    }
}
