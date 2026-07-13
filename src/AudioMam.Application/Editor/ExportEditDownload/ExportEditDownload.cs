using System.Text;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;

namespace AudioMam.Application.Editor.ExportEditDownload;

/// <summary>The client-rendered PCM WAV master (the caller owns/disposes it after streaming), the
/// edit name for the suggested filename, and the delivery rendition to transcode to.</summary>
public sealed record ExportEditDownloadCommand(Stream Master, string EditName, TranscodeFormat Target);

/// <summary>The transcoded rendition plus what the HTTP layer needs to stream it as a download.
/// The caller owns and disposes <see cref="Content"/>.</summary>
public sealed record EditExportDownloadDto(Stream Content, string ContentType, string SuggestedFileName);

/// <summary>
/// Editor export — download path (feature 029 US1). Transcodes a CLIENT-RENDERED PCM WAV master to
/// the chosen delivery rendition (MP3 or Broadcast WAV) by reusing the feature-019 FFmpeg
/// <see cref="IAudioTranscoder"/> unchanged. The source is the uploaded render, not a stored file, so
/// there is no catalog entry, no per-source rights re-check here (rights are enforced at client
/// decode — FR-010), and no audit (downloads are not audited, FR-008).
/// </summary>
public sealed class ExportEditDownloadHandler(IAudioTranscoder transcoder)
{
    public async Task<EditExportDownloadDto> ExecuteAsync(ExportEditDownloadCommand cmd, CancellationToken ct)
    {
        var rendition = await transcoder.TranscodeAsync(cmd.Master, MediaFormat.PcmWav, cmd.Target, ct);
        var fileName = $"{SafeBaseName(cmd.EditName)}.{rendition.FileExtension}";
        return new EditExportDownloadDto(rendition.Content, rendition.ContentType, fileName);
    }

    /// <summary>Strips filesystem-hostile characters while preserving Unicode (Vietnamese survives;
    /// the endpoint RFC 5987-encodes it). Never empty. Mirrors the DownloadFile sanitizer.</summary>
    private static string SafeBaseName(string raw)
    {
        var sb = new StringBuilder(raw.Length);
        foreach (var ch in raw.Trim())
            sb.Append(char.IsControl(ch) || "<>:\"/\\|?*".Contains(ch) ? '_' : ch);
        var cleaned = sb.ToString().Trim().TrimEnd('.');
        return cleaned.Length == 0 ? "export" : cleaned;
    }
}
