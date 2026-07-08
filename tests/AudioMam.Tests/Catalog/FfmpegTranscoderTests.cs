using System.Diagnostics;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Infrastructure.Media;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Sprint 12 T005 — the real FFmpeg transcoder against the standard samples (feature 019 US1/US2,
/// Principle II). Written first (Principle VIII). REQUIRES ffmpeg (with libmp3lame) on PATH; when
/// it is absent the tests no-op (xUnit 2.x has no runtime skip) — CI/dev images install it via
/// api.Dockerfile. Each sample must transcode to a decodable MP3 and to a valid WAV that FFmpeg
/// can re-read.
/// </summary>
public sealed class FfmpegTranscoderTests
{
    private static readonly string FfmpegPath = "ffmpeg";

    private static bool FfmpegAvailable()
    {
        try
        {
            using var p = Process.Start(new ProcessStartInfo(FfmpegPath, "-version")
            {
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                UseShellExecute = false,
                CreateNoWindow = true,
            });
            if (p is null) return false;
            p.WaitForExit(5000);
            return p.HasExited && p.ExitCode == 0;
        }
        catch
        {
            return false;
        }
    }

    private static string SamplePath(string name) =>
        Path.Combine(AppContext.BaseDirectory, "TestData", "samples", name);

    private static FfmpegAudioTranscoder Transcoder() =>
        new(new TranscodeOptions(FfmpegPath, Mp3BitrateKbps: 192));

    [Theory]
    [InlineData("sample-pcm.wav", "pcm_wav")]
    [InlineData("sample-bwf.wav", "bwf")]
    [InlineData("sample-mp2.mp2", "mpeg1_layer2")]
    public async Task Each_sample_transcodes_to_a_decodable_mp3_and_a_valid_wav(string sample, string sourceWire)
    {
        if (!FfmpegAvailable()) return; // no-op when ffmpeg is not installed on this host

        var source = MediaFormat.FromWire(sourceWire);

        await AssertRenditionDecodableAsync(sample, source, TranscodeFormat.Mp3, "mp3", "audio/mpeg");
        await AssertRenditionDecodableAsync(sample, source, TranscodeFormat.BroadcastWav, "wav", "audio/wav");
    }

    private static async Task AssertRenditionDecodableAsync(
        string sample, MediaFormat source, TranscodeFormat target, string ext, string contentType)
    {
        await using var input = File.OpenRead(SamplePath(sample));
        var rendition = await Transcoder().TranscodeAsync(input, source, target, CancellationToken.None);

        rendition.ContentType.Should().Be(contentType);
        rendition.FileExtension.Should().Be(ext);

        // Persist and re-probe with ffmpeg to prove the rendition is a decodable stream.
        var outPath = Path.Combine(Path.GetTempPath(), $"audiomam-verify-{Guid.NewGuid():N}.{ext}");
        try
        {
            await using (var fs = File.Create(outPath))
            {
                await rendition.Content.CopyToAsync(fs);
            }

            new FileInfo(outPath).Length.Should().BeGreaterThan(0);
            await ProbeAsync(outPath);
        }
        finally
        {
            await rendition.Content.DisposeAsync();
            if (File.Exists(outPath)) File.Delete(outPath);
        }
    }

    private static async Task ProbeAsync(string path)
    {
        using var p = Process.Start(new ProcessStartInfo(FfmpegPath, $"-v error -i \"{path}\" -f null -")
        {
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true,
        })!;
        await p.WaitForExitAsync();
        p.ExitCode.Should().Be(0, "the rendition must be a decodable audio stream");
    }
}
