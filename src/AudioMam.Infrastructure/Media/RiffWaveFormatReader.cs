using System.Text;
using AudioMam.Application.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;

namespace AudioMam.Infrastructure.Media;

/// <summary>
/// Hand-written RIFF/WAVE reader (Sprint 9, research §3): walks the chunk list, reads
/// <c>fmt&#160;</c> (PCM <c>1</c> or WAVE_FORMAT_EXTENSIBLE with the PCM sub-format),
/// <c>data</c> (duration = data bytes ÷ byte rate) and <c>bext</c> (presence ⇒ BWF; its
/// Description feeds the default title). Detection is content-based — the caller never passes a
/// file extension. Returns null when the stream is not RIFF/WAVE at all (lets the composite try
/// the next reader); throws typed rejections for RIFF content that is broken or non-PCM.
/// </summary>
public sealed class RiffWaveFormatReader
{
    private const short FormatPcm = 1;
    private const short FormatExtensible = unchecked((short)0xFFFE);

    public async Task<AudioFormatFacts?> TryReadAsync(Stream content, CancellationToken ct)
    {
        content.Position = 0;
        var header = new byte[12];
        if (await ReadUpToAsync(content, header, ct) < 12) return null;
        if (!header.AsSpan(0, 4).SequenceEqual("RIFF"u8)) return null;
        if (!header.AsSpan(8, 4).SequenceEqual("WAVE"u8)) return null;

        short? audioFormat = null, channels = null, bitsPerSample = null;
        int? sampleRate = null, byteRate = null;
        long? dataSize = null;
        string? description = null;
        var sawBext = false;

        var chunkHeader = new byte[8];
        while (true)
        {
            var read = await ReadUpToAsync(content, chunkHeader, ct);
            if (read == 0) break;
            if (read < 8) throw new CorruptMediaException("chunk header cut short");

            var id = Encoding.ASCII.GetString(chunkHeader, 0, 4);
            var size = BitConverter.ToUInt32(chunkHeader, 4);
            var bodyStart = content.Position;

            switch (id)
            {
                case "fmt ":
                {
                    if (size < 16) throw new CorruptMediaException("fmt chunk too small");
                    var fmt = new byte[size];
                    if (await ReadUpToAsync(content, fmt, ct) < size)
                        throw new CorruptMediaException("fmt chunk cut short");
                    audioFormat = BitConverter.ToInt16(fmt, 0);
                    channels = BitConverter.ToInt16(fmt, 2);
                    sampleRate = BitConverter.ToInt32(fmt, 4);
                    byteRate = BitConverter.ToInt32(fmt, 8);
                    bitsPerSample = BitConverter.ToInt16(fmt, 14);
                    if (audioFormat == FormatExtensible)
                    {
                        // Extensible: sub-format GUID at offset 24; PCM iff its first 2 bytes are 1.
                        if (size < 26 || BitConverter.ToInt16(fmt, 24) != FormatPcm)
                            throw new UnsupportedMediaFormatException();
                        audioFormat = FormatPcm;
                    }
                    break;
                }
                case "bext":
                {
                    sawBext = true;
                    var bext = new byte[Math.Min(size, 256)];
                    if (await ReadUpToAsync(content, bext, ct) < bext.Length)
                        throw new CorruptMediaException("bext chunk cut short");
                    description = Encoding.UTF8.GetString(bext).TrimEnd('\0').Trim();
                    if (description.Length == 0) description = null;
                    content.Position = bodyStart + size; // skip the rest of bext
                    break;
                }
                case "data":
                {
                    dataSize = size;
                    if (bodyStart + size > content.Length)
                        throw new CorruptMediaException("data chunk declares more bytes than the file holds");
                    content.Position = bodyStart + size;
                    break;
                }
                default:
                    content.Position = Math.Min(bodyStart + size, content.Length);
                    break;
            }

            if (size % 2 == 1 && content.Position < content.Length) content.Position += 1; // RIFF pad byte
        }

        if (audioFormat is null || dataSize is null)
            throw new CorruptMediaException("missing fmt or data chunk");
        if (audioFormat != FormatPcm)
            throw new UnsupportedMediaFormatException();
        if (byteRate is null or <= 0 || sampleRate is null or <= 0 || channels is null or < 1 || bitsPerSample is null or <= 0)
            throw new CorruptMediaException("invalid fmt values");

        return new AudioFormatFacts(
            sawBext ? MediaFormat.Bwf : MediaFormat.PcmWav,
            DurationMs: dataSize.Value * 1000 / byteRate.Value,
            SampleRateHz: sampleRate.Value,
            Channels: channels.Value,
            BitDepth: bitsPerSample.Value,
            BitRateKbps: null,
            EmbeddedDescription: description);
    }

    private static async Task<int> ReadUpToAsync(Stream stream, byte[] buffer, CancellationToken ct)
    {
        var total = 0;
        while (total < buffer.Length)
        {
            var n = await stream.ReadAsync(buffer.AsMemory(total), ct);
            if (n == 0) break;
            total += n;
        }
        return total;
    }
}
