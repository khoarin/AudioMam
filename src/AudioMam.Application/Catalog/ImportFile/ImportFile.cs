using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog.Mapping;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.ImportFile;

/// <summary>Configured upload limits (bound from <c>Media</c> configuration by the host).</summary>
public sealed record MediaLimits(long MaxUploadBytes);

public sealed record ImportFileCommand(Guid FolderId, Guid OwnerId, string SourceFileName, Stream Content);

/// <summary>
/// Sprint 9 import (FR-006..FR-012): permission check → stage the upload (size-limited streaming)
/// → content-based format read → Sprint 8 defaults with the BWF bext Description as the fallback
/// title → auto-uniquified name (never fails on collision; DB unique index is the arbiter, race
/// losers retry) → file entry + media row in one transaction, blob promoted atomically before the
/// commit and compensated if the commit fails. Every failure path discards the staging so no
/// partial state remains.
/// </summary>
public sealed class ImportFileHandler(
    IFolderRepository folders,
    IFileEntryRepository files,
    IFileMediaRepository fileMedia,
    IReferenceDataReader references,
    IFolderAccessEvaluator access,
    IAudioFormatReader formatReader,
    IMediaStore mediaStore,
    MediaLimits limits,
    IFileHistoryRepository fileHistory,
    IUnitOfWork uow,
    TimeProvider clock)
{
    private const int MaxNameAttempts = 100;

    public async Task<FileDto> ExecuteAsync(ImportFileCommand cmd, CancellationToken ct)
    {
        var owner = new UserId(cmd.OwnerId);
        var baseName = FileName.Create(cmd.SourceFileName);

        var folder = await folders.GetAsync(new FolderId(cmd.FolderId), ct)
                     ?? throw new FolderNotFoundException(cmd.FolderId);

        var rights = await access.GetEffectiveRightsAsync(owner, folder, ct);
        if (!rights.Contains(AccessRight.Browse))
            throw new FolderNotFoundException(cmd.FolderId);
        if (!rights.Contains(AccessRight.Write))
            throw new AccessDeniedException(cmd.FolderId);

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

            var group = await references.GetPrimaryGroupAsync(owner, ct)
                        ?? throw new UnknownReferenceException("group", owner.Value);
            var category = await references.GetDefaultCategoryAsync(ct);
            var status = await references.GetInitialStatusAsync(ct);
            var title = TitleFromDescription(facts.EmbeddedDescription);

            var entry = await AddWithUniquifiedNameAsync(folder.Id, baseName, owner, title, group, category, status, media, ct);

            await fileHistory.AppendAsync(FileHistoryEntry.Created(entry.Id, owner, clock.GetUtcNow()), ct);
            await fileMedia.AddAsync(entry.Id, media, owner, ct);
            await mediaStore.CommitAsync(handle, entry.Id, ct);
            try
            {
                await uow.SaveChangesAsync(ct);
            }
            catch
            {
                // The blob is already promoted; the rows never committed — remove the blob so the
                // catalog and the store stay consistent (no orphaned media for a nonexistent entry).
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

    /// <summary>Try the source name, then "name (2)", "name (3)", … — pre-checking for the fast
    /// path and retrying on the unique-index race so imports never fail on collision (FR-009).</summary>
    private async Task<FileEntry> AddWithUniquifiedNameAsync(
        FolderId folderId, FileName baseName, UserId owner, FileTitle? title,
        GroupId group, CategoryId category, StatusId status, MediaInfo media, CancellationToken ct)
    {
        for (var attempt = 1; attempt <= MaxNameAttempts; attempt++)
        {
            var candidate = attempt == 1 ? baseName : FileName.Create($"{baseName.Value} ({attempt})");
            // Reserve against the whole shown-name domain (live files AND link shown-names, D2) so
            // an import never lands on a name a link already displays in this folder.
            if (await files.ExistsShownNameAsync(folderId, candidate.ComparisonKey, ct))
                continue;

            var entry = FileEntry.CreateImported(folderId, candidate, owner, title, group, category, status, media);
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

    private static FileTitle? TitleFromDescription(string? description)
    {
        if (string.IsNullOrWhiteSpace(description)) return null;
        var trimmed = description.Length > FileName.MaxLength ? description[..FileName.MaxLength] : description;
        return FileTitle.Create(trimmed);
    }
}
