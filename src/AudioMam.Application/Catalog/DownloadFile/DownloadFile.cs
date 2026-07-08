using System.Text;
using AudioMam.Application.Abstractions;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.DownloadFile;

public sealed record DownloadFileQuery(Guid FileId, Guid ActorId);

/// <summary>The stored media plus what the HTTP layer needs to serve it as a download. The caller
/// owns and disposes <see cref="Content"/>. <see cref="SuggestedFileName"/> is the raw (Unicode)
/// name; the endpoint percent-encodes it into the Content-Disposition header.</summary>
public sealed record MediaDownloadDto(Stream Content, string ContentType, string SuggestedFileName);

/// <summary>
/// Sprint 12 download (feature 019 US1, FR-001/FR-002): resolves the live entry (soft-deleted ⇒
/// not found, mirroring Sprint 9 preview) and enforces the read right through the containing
/// folder's policy — denials answer with the not-found shape so nothing leaks. Empty entries
/// (no media) report <see cref="NoMediaException"/>. The stored ORIGINAL bytes are served
/// unaltered in their original format (PCM WAV, BWF, or MPEG-1 Layer II) — no transcode, so the
/// download is a lossless, byte-faithful copy. NOT audited — download records no history entry.
/// </summary>
public sealed class DownloadFileHandler(
    IFileEntryRepository files,
    IFolderRepository folders,
    IFolderAccessEvaluator access,
    IMediaStore mediaStore)
{
    public async Task<MediaDownloadDto> ExecuteAsync(DownloadFileQuery query, CancellationToken ct)
    {
        var entry = await files.GetAsync(new FileId(query.FileId), ct)
                    ?? throw new FileEntryNotFoundException(query.FileId);

        var folder = await folders.GetAsync(entry.FolderId, ct)
                     ?? throw new FileEntryNotFoundException(query.FileId);

        var actor = new UserId(query.ActorId);
        if (actor != entry.OwnerId)
        {
            var rights = await access.GetEffectiveRightsAsync(actor, folder, ct);
            if (!rights.Contains(AccessRight.Read))
                throw new FileEntryNotFoundException(query.FileId);
        }

        if (entry.Media is null)
            throw new NoMediaException(query.FileId);

        var blob = await mediaStore.OpenReadAsync(entry.Id, ct)
                   ?? throw new NoMediaException(query.FileId);

        var (contentType, extension) = ServeAs(entry.Media.Format);
        var fileName = $"{SafeBaseName(entry.Title?.Value ?? entry.Name.Value)}.{extension}";
        return new MediaDownloadDto(blob.Content, contentType, fileName);
    }

    /// <summary>The content type and file extension for the stored format (unaltered bytes).
    /// PCM WAV and BWF are WAV containers; MPEG-1 Layer II is served as audio/mpeg.</summary>
    private static (string ContentType, string Extension) ServeAs(MediaFormat format)
        => format == MediaFormat.Mpeg1Layer2 ? ("audio/mpeg", "mp2") : ("audio/wav", "wav");

    /// <summary>Strips filesystem-hostile characters while preserving Unicode (Vietnamese survives;
    /// the endpoint RFC 5987-encodes it). Never empty.</summary>
    private static string SafeBaseName(string raw)
    {
        var sb = new StringBuilder(raw.Length);
        foreach (var ch in raw.Trim())
            sb.Append(char.IsControl(ch) || "<>:\"/\\|?*".Contains(ch) ? '_' : ch);
        var cleaned = sb.ToString().Trim().TrimEnd('.');
        return cleaned.Length == 0 ? "download" : cleaned;
    }
}
