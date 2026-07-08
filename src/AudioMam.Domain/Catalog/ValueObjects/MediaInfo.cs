namespace AudioMam.Domain.Catalog.ValueObjects;

/// <summary>
/// Technical properties of a file entry's stored audio, read from the content at import
/// (Sprint 9 FR-008; data-model.md). Value object — constructed only from
/// <c>IAudioFormatReader</c> facts plus upload facts, immutable once attached to an entry.
/// Bit depth applies to PCM/BWF only; bit rate to MPEG-1 Layer II only (mutually exclusive).
/// </summary>
public sealed record MediaInfo
{
    /// <summary>2 GiB — the per-file upload limit fixed by clarification (FR-013).</summary>
    public const long MaxSizeBytes = 2_147_483_648;

    public const int MaxSourceFileNameLength = 255;

    public MediaFormat Format { get; }
    public long DurationMs { get; }
    public int SampleRateHz { get; }
    public short Channels { get; }
    public short? BitDepth { get; }
    public int? BitRateKbps { get; }
    public long SizeBytes { get; }

    /// <summary>The original OS file name as dropped, preserved verbatim.</summary>
    public string SourceFileName { get; }

    private MediaInfo(
        MediaFormat format, long durationMs, int sampleRateHz, short channels,
        short? bitDepth, int? bitRateKbps, long sizeBytes, string sourceFileName)
    {
        Format = format;
        DurationMs = durationMs;
        SampleRateHz = sampleRateHz;
        Channels = channels;
        BitDepth = bitDepth;
        BitRateKbps = bitRateKbps;
        SizeBytes = sizeBytes;
        SourceFileName = sourceFileName;
    }

    public static MediaInfo Create(
        MediaFormat format, long durationMs, int sampleRateHz, short channels,
        short? bitDepth, int? bitRateKbps, long sizeBytes, string sourceFileName)
    {
        if (durationMs <= 0)
            throw new DomainException("Media duration must be positive.");
        if (sampleRateHz <= 0)
            throw new DomainException("Media sample rate must be positive.");
        if (channels < 1)
            throw new DomainException("Media channel count must be at least 1.");
        if (sizeBytes <= 0 || sizeBytes > MaxSizeBytes)
            throw new DomainException($"Media size must be between 1 and {MaxSizeBytes} bytes.");
        if (string.IsNullOrWhiteSpace(sourceFileName) || sourceFileName.Length > MaxSourceFileNameLength)
            throw new DomainException("Media source file name is required and bounded at 255 characters.");

        var isMpeg = format == MediaFormat.Mpeg1Layer2;
        if (isMpeg && bitDepth is not null)
            throw new DomainException("Media bit depth does not apply to MPEG-1 Layer II.");
        if (isMpeg && bitRateKbps is null or <= 0)
            throw new DomainException("Media bit rate is required for MPEG-1 Layer II.");
        if (!isMpeg && bitDepth is null or <= 0)
            throw new DomainException("Media bit depth is required for PCM/BWF.");
        if (!isMpeg && bitRateKbps is not null)
            throw new DomainException("Media bit rate does not apply to PCM/BWF.");

        return new MediaInfo(format, durationMs, sampleRateHz, channels, bitDepth, bitRateKbps, sizeBytes, sourceFileName);
    }
}
