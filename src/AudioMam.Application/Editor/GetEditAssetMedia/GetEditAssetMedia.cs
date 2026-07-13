using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Editor.Ports;
using AudioMam.Domain.Editor.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Editor.GetEditAssetMedia;

public sealed record GetEditAssetMediaQuery(Guid AssetId, Guid OwnerId);

/// <summary>A readable asset stream + its HTTP facts. The caller owns and disposes the stream.</summary>
public sealed record EditAssetMediaDto(Stream Content, string ContentType, long Length);

/// <summary>
/// Sprint 22 US2: stream an edit asset's rendered audio for playback/decode — OWNER-SCOPED (an
/// edit asset is private to the editing user, like a saved edit; research §9). A foreign or
/// missing id surfaces as not-found; a stored bounce is always <c>audio/wav</c> today.
/// </summary>
public sealed class GetEditAssetMediaHandler(IEditAssetRepository assets, IMediaStore mediaStore)
{
    public async Task<EditAssetMediaDto> ExecuteAsync(GetEditAssetMediaQuery query, CancellationToken ct)
    {
        var asset = await assets.GetAsync(new EditAssetId(query.AssetId), new UserId(query.OwnerId), ct)
                    ?? throw new EditAssetNotFoundException(query.AssetId);
        var blob = await mediaStore.OpenReadAsync(new FileId(asset.Id.Value), ct)
                   ?? throw new EditAssetNotFoundException(query.AssetId);
        return new EditAssetMediaDto(blob.Content, "audio/wav", blob.Length);
    }
}
