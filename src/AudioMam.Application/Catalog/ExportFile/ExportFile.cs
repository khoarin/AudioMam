using System.Text;
using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog.Mapping;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Identity.Ports;

namespace AudioMam.Application.Catalog.ExportFile;

public sealed record ExportFileCommand(Guid FileId, Guid ActorId);

/// <summary>The canonical media format label written to the drop-folder and reported to the
/// caller (feature 019 US2). Bound from <c>Export:CanonicalFormat</c>.</summary>
public sealed record ExportSettings(string CanonicalFormat);

/// <summary>
/// Sprint 12 watch-folder export (feature 019 US2, FR-003..FR-007): resolves the live entry
/// (soft-deleted ⇒ not found) and enforces the read right (denials answer not-found), requires
/// media, verifies the drop-folder is writable BEFORE transcoding, transcodes the stored bytes to
/// the canonical broadcast format, writes that media plus a Dalet-style XML sidecar atomically
/// under a UNIQUE base name (never overwriting), and appends one <c>exported</c> history entry in
/// the same transaction. The file's status is never changed (FR-014). Single file only (FR-015).
/// <para>Ordering: the drop-folder pair (the deliverable) is written first, then the history entry
/// is committed — so a downstream watcher never sees a partial pair (FR-005); a rare commit
/// failure after the write leaves an unaudited artifact that a retry re-exports under a new name.</para>
/// </summary>
public sealed class ExportFileHandler(
    IFileEntryRepository files,
    IFolderRepository folders,
    IFolderAccessEvaluator access,
    IMediaStore mediaStore,
    IAudioTranscoder transcoder,
    IWatchFolderExportStore exportStore,
    IReferenceDataReader references,
    ILanguageReader languages,
    ICategoryRepository categories,
    IGroupRepository groups,
    IFileHistoryRepository history,
    IUnitOfWork uow,
    TimeProvider clock,
    ExportSettings settings)
{
    public async Task<ExportResultDto> ExecuteAsync(ExportFileCommand cmd, CancellationToken ct)
    {
        var entry = await files.GetAsync(new FileId(cmd.FileId), ct)
                    ?? throw new FileEntryNotFoundException(cmd.FileId);

        var folder = await folders.GetAsync(entry.FolderId, ct)
                     ?? throw new FileEntryNotFoundException(cmd.FileId);

        var actor = new UserId(cmd.ActorId);
        if (actor != entry.OwnerId)
        {
            var rights = await access.GetEffectiveRightsAsync(actor, folder, ct);
            if (!rights.Contains(AccessRight.Read))
                throw new FileEntryNotFoundException(cmd.FileId);
        }

        if (entry.Media is null)
            throw new NoMediaException(cmd.FileId);

        // Fail fast on an unavailable sink before spending a transcode (FR-006).
        await exportStore.EnsureWritableAsync(ct);

        var xml = await BuildSidecarAsync(entry, ct);

        var blob = await mediaStore.OpenReadAsync(entry.Id, ct)
                   ?? throw new NoMediaException(cmd.FileId);

        var baseName = UniqueBaseName(entry.Title?.Value ?? entry.Name.Value, clock.GetUtcNow());

        TranscodedAudio rendition;
        await using (blob.Content)
        {
            rendition = await transcoder.TranscodeAsync(
                blob.Content, entry.Media.Format, TranscodeFormat.BroadcastWav, ct);
        }

        await using (rendition.Content)
        {
            await exportStore.WritePairAsync(baseName, rendition.Content, rendition.FileExtension, xml, ct);
        }

        await history.AppendAsync(
            FileHistoryEntry.Exported(entry.Id, actor, clock.GetUtcNow(), baseName, settings.CanonicalFormat), ct);
        await uow.SaveChangesAsync(ct);

        return new ExportResultDto(baseName, settings.CanonicalFormat);
    }

    private async Task<string> BuildSidecarAsync(FileEntry entry, CancellationToken ct)
    {
        var status = await references.GetStatusAsync(entry.StatusId, ct);
        var category = await categories.GetAsync(entry.CategoryId, ct);
        var group = await groups.GetAsync(entry.GroupId, ct);

        string? languageName = null;
        if (entry.LanguageId is { } languageId)
        {
            var all = await languages.ListAsync(ct);
            languageName = all.FirstOrDefault(l => l.Id == languageId)?.Name;
        }

        return DaletSidecarWriter.Write(
            entry,
            group?.Name.Value ?? string.Empty,
            category?.Name.Value ?? string.Empty,
            status?.Code ?? string.Empty,
            languageName);
    }

    /// <summary>A base name that never collides: sanitized title/name + a UTC timestamp to the
    /// millisecond (FR-005, clarification — unique per export).</summary>
    private static string UniqueBaseName(string raw, DateTimeOffset now)
    {
        var sb = new StringBuilder(raw.Length);
        foreach (var ch in raw.Trim())
            sb.Append(char.IsControl(ch) || "<>:\"/\\|?*".Contains(ch) ? '_' : ch);
        var cleaned = sb.ToString().Trim().TrimEnd('.');
        if (cleaned.Length == 0) cleaned = "export";
        return $"{cleaned}-{now.UtcDateTime:yyyyMMddTHHmmssfffZ}";
    }
}
