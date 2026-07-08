namespace AudioMam.Domain.Catalog.ValueObjects;

/// <summary>
/// The closed set of audio formats this platform reads (Sprint 9 clarified codec scope):
/// PCM WAV, BWF, MPEG-1 Layer II. Serialized to the contract via <see cref="Wire"/>
/// (<c>pcm_wav</c> | <c>bwf</c> | <c>mpeg1_layer2</c>). Extending the set is a spec-level
/// change, not a data change.
/// </summary>
public sealed record MediaFormat
{
    public static readonly MediaFormat PcmWav = new("pcm_wav");
    public static readonly MediaFormat Bwf = new("bwf");
    public static readonly MediaFormat Mpeg1Layer2 = new("mpeg1_layer2");

    public static IReadOnlyList<MediaFormat> All { get; } = [PcmWav, Bwf, Mpeg1Layer2];

    /// <summary>Stable contract/persistence value.</summary>
    public string Wire { get; }

    private MediaFormat(string wire) => Wire = wire;

    public static MediaFormat FromWire(string wire) =>
        All.FirstOrDefault(f => f.Wire == wire)
        ?? throw new DomainException($"Media format '{wire}' is not supported.");

    public override string ToString() => Wire;
}
