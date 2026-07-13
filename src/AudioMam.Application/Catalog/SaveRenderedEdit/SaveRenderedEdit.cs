using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog.ImportFile;
using AudioMam.Application.Catalog.Mapping;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.SaveRenderedEdit;

/// <summary>`Format` is the wire token of the target catalog format: "pcm_wav" | "bwf" (FR-009).</summary>
public sealed record SaveRenderedEditCommand(Guid FolderId, Guid OwnerId, string Name, string Format, Stream Content);

/// <summary>
/// Sprint 22 US3 (FR-008/FR-009/FR-010): save a CLIENT-RENDERED edit master (whole edit, an
/// all-tracks range mixdown, or a solo segment — the server does not distinguish) as a NEW managed
/// catalog file — the mirror image of Export (029), writing INTO the catalog instead of out.
/// Mirrors the import discipline exactly: write-permission check BEFORE staging → stage → for
/// <c>bwf</c> route the staged PCM master through the existing transcoder (BroadcastWav; the
/// rendition is re-staged and becomes the stored blob), for <c>pcm_wav</c> store the master AS-IS
/// (the client's canonical PCM WAV needs no transcode — research §5) → content-based format read →
/// defaults + auto-uniquified name + <c>Created</c> history → rows + blob committed atomically,
/// compensated on failure. Every failure path discards the staging.
/// </summary>
public sealed class SaveRenderedEditHandler(
    IFolderRepository folders,
    IFileEntryRepository files,
    IFileMediaRepository fileMedia,
    IReferenceDataReader references,
    IFolderAccessEvaluator access,
    IAudioFormatReader formatReader,
    IAudioTranscoder transcoder,
    IMediaStore mediaStore,
    MediaLimits limits,
    IFileHistoryRepository fileHistory,
    IUnitOfWork uow,
    TimeProvider clock)
{
    private const int MaxNameAttempts = 100;

    public async Task<FileDto> ExecuteAsync(SaveRenderedEditCommand cmd, CancellationToken ct)
    {
        if (cmd.Format is not ("pcm_wav" or "bwf"))
            throw new UnsupportedMediaFormatException(); // refuse before any upload byte is staged

        var owner = new UserId(cmd.OwnerId);
        var baseName = FileName.Create(cmd.Name);

        var folder = await folders.GetAsync(new FolderId(cmd.FolderId), ct)
                     ?? throw new FolderNotFoundException(cmd.FolderId);
        var rights = await access.GetEffectiveRightsAsync(owner, folder, ct);
        if (!rights.Contains(AccessRight.Browse))
            throw new FolderNotFoundException(cmd.FolderId);
        if (!rights.Contains(AccessRight.Write))
            throw new AccessDeniedException(cmd.FolderId); // refused UP FRONT (FR-009) — before staging

        var handle = await mediaStore.StageAsync(cmd.Content, limits.MaxUploadBytes, ct);
        try
        {
            if (cmd.Format == "bwf")
            {
                // Route the PCM master through the existing FFmpeg path — ONE canonical Broadcast
                // WAV definition (research §5); the rendition becomes the stored blob.
                MediaStagingHandle bwfHandle;
                await using (var staged = await mediaStore.OpenStagedAsync(handle, ct))
                {
                    var rendition = await transcoder.TranscodeAsync(
                        staged, MediaFormat.PcmWav, TranscodeFormat.BroadcastWav, ct);
                    await using (rendition.Content)
                    {
                        bwfHandle = await mediaStore.StageAsync(rendition.Content, limits.MaxUploadBytes, ct);
                    }
                }
                await mediaStore.DiscardAsync(handle); // the PCM master's staging is no longer needed
                handle = bwfHandle;
            }

            AudioFormatFacts facts;
            await using (var staged = await mediaStore.OpenStagedAsync(handle, ct))
            {
                facts = await formatReader.ReadAsync(staged, ct);
            }

            var media = MediaInfo.Create(
                facts.Format, facts.DurationMs, facts.SampleRateHz, facts.Channels,
                facts.BitDepth, facts.BitRateKbps, handle.Length, $"{cmd.Name}.wav");

            var group = await references.GetPrimaryGroupAsync(owner, ct)
                        ?? throw new UnknownReferenceException("group", owner.Value);
            var category = await references.GetDefaultCategoryAsync(ct);
            var status = await references.GetInitialStatusAsync(ct);

            var entry = await AddWithUniquifiedNameAsync(folder.Id, baseName, owner, group, category, status, media, ct);

            await fileHistory.AppendAsync(FileHistoryEntry.Created(entry.Id, owner, clock.GetUtcNow()), ct);
            await fileMedia.AddAsync(entry.Id, media, owner, ct);
            await mediaStore.CommitAsync(handle, entry.Id, ct);
            try
            {
                await uow.SaveChangesAsync(ct);
            }
            catch
            {
                await mediaStore.DeleteAsync(entry.Id, ct);
                throw;
            }

            return entry.ToDto();
        }
        catch
        {
            await mediaStore.DiscardAsync(handle);
            throw;
        }
    }

    /// <summary>Same auto-uniquify rule as import: try the name, then "name (2)", "name (3)", …</summary>
    private async Task<FileEntry> AddWithUniquifiedNameAsync(
        FolderId folderId, FileName baseName, UserId owner,
        GroupId group, CategoryId category, StatusId status, MediaInfo media, CancellationToken ct)
    {
        for (var attempt = 1; attempt <= MaxNameAttempts; attempt++)
        {
            var candidate = attempt == 1 ? baseName : FileName.Create($"{baseName.Value} ({attempt})");
            if (await files.ExistsShownNameAsync(folderId, candidate.ComparisonKey, ct))
                continue;

            var entry = FileEntry.CreateImported(folderId, candidate, owner, title: null, group, category, status, media);
            try
            {
                await files.AddAsync(entry, ct);
                return entry;
            }
            catch (DuplicateFileNameException)
            {
                // Race loser — the DB unique index is the arbiter; try the next suffix.
            }
        }

        throw new MediaNameExhaustedException(baseName.Value);
    }
}
