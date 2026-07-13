using System.Text;
using AudioMam.Application.Abstractions;
using AudioMam.Application.Editor.Mapping;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Editor;
using AudioMam.Domain.Editor.Ports;
using AudioMam.Domain.Editor.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Editor.ExportEditToWatchFolder;

/// <summary>The client-rendered PCM WAV master (owned/disposed by the caller), the edit name, the
/// delivery rendition, and — when the edit is saved — its id for the audit and the acting user.</summary>
public sealed record ExportEditToWatchFolderCommand(Stream Master, string EditName, TranscodeFormat Target, Guid? EditId, Guid ActorId);

/// <summary>The unique base name written to the drop-folder and the delivered format (mp3 | bwf).
/// A NEW DTO — not feature-019's ExportResultDto, whose enum is [bwf, pcm_wav].</summary>
public sealed record EditExportResultDto(string ExportedAs, string Format);

/// <summary>
/// Editor export — watch-folder path (feature 029 US2). Reuses feature-019's delivery machinery
/// unchanged: fail-fast on an unwritable sink BEFORE transcoding, transcode the client-rendered
/// master to the chosen rendition, and write it plus a minimal XML sidecar atomically under a UNIQUE
/// base name (never overwriting). On success, records an <c>Exported</c> audit on the SAVED EDIT's
/// history when <see cref="ExportEditToWatchFolderCommand.EditId"/> resolves to an edit the actor owns
/// (best-effort — an unsaved/foreign edit is not an error, FR-008). Pair-first, audit-after, so a
/// downstream watcher never sees a pair that failed to audit.
/// </summary>
public sealed class ExportEditToWatchFolderHandler(
    IWatchFolderExportStore exportStore,
    IAudioTranscoder transcoder,
    IEditRepository edits,
    IEditHistoryRepository history,
    IUnitOfWork uow,
    TimeProvider clock)
{
    public async Task<EditExportResultDto> ExecuteAsync(ExportEditToWatchFolderCommand cmd, CancellationToken ct)
    {
        // Fail fast on an unavailable sink before spending a transcode.
        await exportStore.EnsureWritableAsync(ct);

        var formatWire = Wire(cmd.Target);
        var xml = EditExportSidecarWriter.Write(cmd.EditName, formatWire);
        var baseName = UniqueBaseName(cmd.EditName, clock.GetUtcNow());

        var rendition = await transcoder.TranscodeAsync(cmd.Master, MediaFormat.PcmWav, cmd.Target, ct);
        await using (rendition.Content)
        {
            await exportStore.WritePairAsync(baseName, rendition.Content, rendition.FileExtension, xml, ct);
        }

        // Audit on the saved edit (best-effort): only when it resolves to an edit this actor owns.
        if (cmd.EditId is { } editId)
        {
            var actor = new UserId(cmd.ActorId);
            var edit = await edits.GetAsync(actor, new EditId(editId), ct);
            if (edit is not null)
            {
                await history.AppendAsync(
                    EditHistoryEntry.Exported(edit.Id, actor, clock.GetUtcNow(), baseName, formatWire), ct);
                await uow.SaveChangesAsync(ct);
            }
        }

        return new EditExportResultDto(baseName, formatWire);
    }

    private static string Wire(TranscodeFormat target) => target == TranscodeFormat.Mp3 ? "mp3" : "bwf";

    /// <summary>Sanitized name + a UTC timestamp to the millisecond — unique per export, never
    /// overwriting (mirrors the feature-019 scheme).</summary>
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
