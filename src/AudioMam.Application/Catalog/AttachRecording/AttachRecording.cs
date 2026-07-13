using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog.ImportFile;
using AudioMam.Application.Catalog.Mapping;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.AttachRecording;

public sealed record AttachRecordingCommand(Guid FileId, Guid OwnerId, string SourceFileName, Stream Content);

/// <summary>
/// Sprint 19 recording (feature 027, FR-011): attach captured audio to an EXISTING empty file — the
/// reserved recording destination. Mirrors <see cref="ImportFileHandler"/>'s staging discipline
/// (stage → content-based format read → media row + blob, atomically; no partial state on any
/// failure) but targets an existing entry instead of creating one: it loads the file, requires the
/// write right on its folder (owner always allowed), rejects a non-empty target (never overwrites,
/// FR-013), sets the media via the guarded domain op, and updates the entry. New-file recording
/// (US3) reuses <see cref="ImportFileHandler"/> and is not handled here.
/// </summary>
public sealed class AttachRecordingHandler(
    IFileEntryRepository files,
    IFolderRepository folders,
    IFolderAccessEvaluator access,
    IAudioFormatReader formatReader,
    IMediaStore mediaStore,
    IFileMediaRepository fileMedia,
    MediaLimits limits,
    IUnitOfWork uow)
{
    public async Task<FileDto> ExecuteAsync(AttachRecordingCommand cmd, CancellationToken ct)
    {
        var owner = new UserId(cmd.OwnerId);
        var file = await files.GetAsync(new FileId(cmd.FileId), ct)
                   ?? throw new FileEntryNotFoundException(cmd.FileId);

        // Write right on the containing folder (owner always allowed); invisible ⇒ not-found (no leak).
        if (owner != file.OwnerId)
        {
            var folder = await folders.GetAsync(file.FolderId, ct)
                         ?? throw new FileEntryNotFoundException(cmd.FileId);
            var rights = await access.GetEffectiveRightsAsync(owner, folder, ct);
            if (!rights.Contains(AccessRight.Browse))
                throw new FileEntryNotFoundException(cmd.FileId);
            if (!rights.Contains(AccessRight.Write))
                throw new AccessDeniedException(folder.Id.Value);
        }

        // A non-empty target is never overwritten (FR-013) — fail fast before staging.
        if (file.Media is not null)
            throw new FileAlreadyHasMediaException(cmd.FileId);

        var handle = await mediaStore.StageAsync(cmd.Content, limits.MaxUploadBytes, ct);
        try
        {
            AudioFormatFacts facts;
            await using (var staged = await mediaStore.OpenStagedAsync(handle, ct))
            {
                facts = await formatReader.ReadAsync(staged, ct);
            }

            var media = MediaInfo.Create(
                facts.Format, facts.DurationMs, facts.SampleRateHz, facts.Channels,
                facts.BitDepth, facts.BitRateKbps, handle.Length, cmd.SourceFileName);

            file.AttachRecordedMedia(media); // guarded: empty + live (defense in depth)
            // Media persists via the file_media row (like import); the files row is unchanged by a
            // recording (same folder/name/status), so no files-table update is needed.
            await fileMedia.AddAsync(file.Id, media, owner, ct);
            await mediaStore.CommitAsync(handle, file.Id, ct);
            try
            {
                await uow.SaveChangesAsync(ct);
            }
            catch
            {
                // The blob is promoted; the row change never committed — remove the blob so the
                // catalog and the store stay consistent (mirrors ImportFileHandler).
                await mediaStore.DeleteAsync(file.Id, ct);
                throw;
            }

            return file.ToDto();
        }
        catch
        {
            await mediaStore.DiscardAsync(handle);
            throw;
        }
    }
}
