using System.Diagnostics;
using AudioMam.Application.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;

namespace AudioMam.Infrastructure.Media;

/// <summary>Configuration for the FFmpeg transcoder (bound from <c>Download</c>/<c>Export</c>).</summary>
public sealed record TranscodeOptions(string FfmpegPath, int Mp3BitrateKbps);

/// <summary>
/// FFmpeg <see cref="IAudioTranscoder"/> adapter (feature 019, research §1): stages the source
/// bytes to a temp file, invokes the FFmpeg CLI to produce the target rendition in a second temp
/// file, and returns a delete-on-close read stream over it. Staging avoids stdin/stdout pipe
/// deadlock for large files; a non-zero exit surfaces as <see cref="TranscodeFailedException"/>.
/// The stored original is never modified — this only reads it. Requires ffmpeg (with libmp3lame)
/// on PATH; the API container image installs it.
/// </summary>
public sealed class FfmpegAudioTranscoder(TranscodeOptions options) : IAudioTranscoder
{
    public async Task<TranscodedAudio> TranscodeAsync(
        Stream source, MediaFormat sourceFormat, TranscodeFormat target, CancellationToken ct)
    {
        var inputPath = Path.Combine(Path.GetTempPath(), $"audiomam-xcode-{Guid.NewGuid():N}.in");
        var (extension, contentType, args) = Plan(target, out var outputSuffix);
        var outputPath = Path.Combine(Path.GetTempPath(), $"audiomam-xcode-{Guid.NewGuid():N}.{outputSuffix}");

        try
        {
            await using (var staging = new FileStream(
                inputPath, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, useAsync: true))
            {
                await source.CopyToAsync(staging, ct);
            }

            await RunFfmpegAsync(args(inputPath, outputPath), ct);

            // Delete-on-close: the returned stream is the transient rendition; it vanishes when the
            // HTTP layer / caller disposes it.
            return new TranscodedAudio(
                new FileStream(outputPath, FileMode.Open, FileAccess.Read, FileShare.None, 81920,
                    FileOptions.Asynchronous | FileOptions.DeleteOnClose),
                contentType,
                extension);
        }
        catch (TranscodeFailedException)
        {
            TryDelete(outputPath);
            throw;
        }
        catch (Exception ex)
        {
            TryDelete(outputPath);
            throw new TranscodeFailedException(ex.Message);
        }
        finally
        {
            TryDelete(inputPath);
        }
    }

    private (string Extension, string ContentType, Func<string, string, string[]> Args) Plan(
        TranscodeFormat target, out string outputSuffix)
    {
        switch (target)
        {
            case TranscodeFormat.Mp3:
                outputSuffix = "mp3";
                return ("mp3", "audio/mpeg", (input, output) =>
                    ["-hide_banner", "-nostdin", "-y", "-i", input, "-vn",
                     "-codec:a", "libmp3lame", "-b:a", $"{options.Mp3BitrateKbps}k", "-f", "mp3", output]);
            case TranscodeFormat.BroadcastWav:
                outputSuffix = "wav";
                return ("wav", "audio/wav", (input, output) =>
                    ["-hide_banner", "-nostdin", "-y", "-i", input, "-vn",
                     "-c:a", "pcm_s16le", "-write_bext", "1", "-f", "wav", output]);
            default:
                throw new ArgumentOutOfRangeException(nameof(target), target, null);
        }
    }

    private async Task RunFfmpegAsync(string[] args, CancellationToken ct)
    {
        var psi = new ProcessStartInfo(options.FfmpegPath)
        {
            RedirectStandardError = true,
            RedirectStandardOutput = true,
            UseShellExecute = false,
            CreateNoWindow = true,
        };
        foreach (var arg in args) psi.ArgumentList.Add(arg);

        using var process = new Process { StartInfo = psi };
        try
        {
            if (!process.Start())
                throw new TranscodeFailedException("FFmpeg could not be started.");
        }
        catch (Exception ex) when (ex is not TranscodeFailedException)
        {
            throw new TranscodeFailedException($"FFmpeg could not be started: {ex.Message}");
        }

        var stderr = await process.StandardError.ReadToEndAsync(ct);
        await process.WaitForExitAsync(ct);

        if (process.ExitCode != 0)
        {
            var tail = stderr.Length > 500 ? stderr[^500..] : stderr;
            throw new TranscodeFailedException($"FFmpeg exited {process.ExitCode}: {tail}");
        }
    }

    private static void TryDelete(string path)
    {
        try
        {
            if (File.Exists(path)) File.Delete(path);
        }
        catch (IOException)
        {
            // Best-effort temp cleanup.
        }
    }
}
