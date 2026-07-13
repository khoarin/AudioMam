using AudioMam.Domain.Editor.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Domain.Editor;

/// <summary>
/// Aggregate root: an owner-scoped, editor-internal rendered asset — a merge bounce (Sprint 22,
/// feature 032, US2). NOT a catalog file (no folder, no metadata, no browse/search — clarification
/// Q2): the envelope references it via <c>sourceKind: "asset"</c> and playback streams it from the
/// editor surface. Bytes live in the media store keyed by <see cref="Id"/>; this aggregate carries
/// only the immutable audio facts the editor needs. Format facts stay primitive here — the Editor
/// context does not take a Domain dependency on Catalog value objects (port isolation).
/// </summary>
public sealed class EditAsset
{
    /// <summary>The platform's standard media cap (2 GiB) — the same bound import/record enforce.</summary>
    public const long MaxSizeBytes = 2_147_483_648;

    public EditAssetId Id { get; }
    public UserId OwnerId { get; }
    /// <summary>Wire format token of the rendered bounce (always <c>pcm_wav</c> today).</summary>
    public string Format { get; }
    public long DurationMs { get; }
    public int SampleRateHz { get; }
    public int Channels { get; }
    public int? BitDepth { get; }
    public long SizeBytes { get; }
    public DateTimeOffset CreatedAt { get; }

    private EditAsset(
        EditAssetId id, UserId ownerId, string format, long durationMs, int sampleRateHz,
        int channels, int? bitDepth, long sizeBytes, DateTimeOffset createdAt)
    {
        Id = id;
        OwnerId = ownerId;
        Format = format;
        DurationMs = durationMs;
        SampleRateHz = sampleRateHz;
        Channels = channels;
        BitDepth = bitDepth;
        SizeBytes = sizeBytes;
        CreatedAt = createdAt;
    }

    /// <summary>Register a just-uploaded merge bounce (facts from the content-based format read).</summary>
    public static EditAsset Create(
        UserId owner, string format, long durationMs, int sampleRateHz,
        int channels, int? bitDepth, long sizeBytes, DateTimeOffset now)
    {
        if (string.IsNullOrWhiteSpace(format))
            throw new DomainException("An edit asset needs a media format.");
        if (durationMs < 0)
            throw new DomainException("An edit asset's duration cannot be negative.");
        if (sampleRateHz <= 0)
            throw new DomainException("An edit asset's sample rate must be positive.");
        if (channels <= 0)
            throw new DomainException("An edit asset needs at least one channel.");
        if (sizeBytes <= 0 || sizeBytes > MaxSizeBytes)
            throw new DomainException("An edit asset's size must be positive and within the 2 GiB media cap.");
        return new EditAsset(EditAssetId.New(), owner, format, durationMs, sampleRateHz, channels, bitDepth, sizeBytes, now);
    }

    /// <summary>Rebuild an asset from persisted state (Infrastructure rehydration only).</summary>
    public static EditAsset Reconstitute(
        EditAssetId id, UserId ownerId, string format, long durationMs, int sampleRateHz,
        int channels, int? bitDepth, long sizeBytes, DateTimeOffset createdAt)
        => new(id, ownerId, format, durationMs, sampleRateHz, channels, bitDepth, sizeBytes, createdAt);
}
