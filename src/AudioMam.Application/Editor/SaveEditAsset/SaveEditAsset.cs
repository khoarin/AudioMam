using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog.ImportFile;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Editor;
using AudioMam.Domain.Editor.Ports;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Editor.SaveEditAsset;

public sealed record SaveEditAssetCommand(Guid OwnerId, Stream Content);

/// <summary>The stored asset's facts — what the editor needs to place the merged segment.</summary>
public sealed record EditAssetDto(
    Guid Id, long DurationMs, int SampleRateHz, int Channels, int? BitDepth, long SizeBytes);

/// <summary>
/// Sprint 22 US2 (FR-006): store a CLIENT-RENDERED merge bounce as an owner-scoped edit asset —
/// internal to the editor, never a catalog file (clarification Q2). Follows the import discipline
/// exactly (research §4): stage the upload (size-limited streaming) → content-based format read →
/// asset row + blob committed atomically before the transaction, compensated if the commit fails;
/// every failure path discards the staging so no partial state remains. Reuses the Catalog media
/// PORTS (store/format reader), not Catalog internals — the same seam the export handlers use.
/// </summary>
public sealed class SaveEditAssetHandler(
    IMediaStore mediaStore,
    IAudioFormatReader formatReader,
    IEditAssetRepository assets,
    MediaLimits limits,
    IUnitOfWork uow,
    TimeProvider clock)
{
    public async Task<EditAssetDto> ExecuteAsync(SaveEditAssetCommand cmd, CancellationToken ct)
    {
        var handle = await mediaStore.StageAsync(cmd.Content, limits.MaxUploadBytes, ct);
        try
        {
            AudioFormatFacts facts;
            await using (var staged = await mediaStore.OpenStagedAsync(handle, ct))
            {
                facts = await formatReader.ReadAsync(staged, ct);
            }

            var asset = EditAsset.Create(
                new UserId(cmd.OwnerId), facts.Format.Wire, facts.DurationMs, facts.SampleRateHz,
                facts.Channels, facts.BitDepth, handle.Length, clock.GetUtcNow());

            await assets.AddAsync(asset, ct);
            // The blob shares the media store's guid-keyed layout; the asset id is its key.
            await mediaStore.CommitAsync(handle, new FileId(asset.Id.Value), ct);
            try
            {
                await uow.SaveChangesAsync(ct);
            }
            catch
            {
                // Blob promoted but the row never committed — remove it so store and DB stay consistent.
                await mediaStore.DeleteAsync(new FileId(asset.Id.Value), ct);
                throw;
            }

            return new EditAssetDto(
                asset.Id.Value, asset.DurationMs, asset.SampleRateHz, asset.Channels, asset.BitDepth, asset.SizeBytes);
        }
        catch
        {
            await mediaStore.DiscardAsync(handle);
            throw;
        }
    }
}
