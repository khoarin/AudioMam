using AudioMam.Application.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Infrastructure.Media;
using FluentAssertions;

namespace AudioMam.Tests.Infrastructure.Media;

/// <summary>
/// Sprint 9 T026 (US2) — content-based format identification and technical-property extraction
/// against the standard sample fixtures (constitution Principle II; FR-007/FR-008). Reading the
/// BWF and MP2 samples correctly is a hard acceptance criterion. Written first (Principle VIII).
/// </summary>
public sealed class FormatReaderTests
{
    private static string Sample(string name) =>
        Path.Combine(AppContext.BaseDirectory, "TestData", "samples", name);

    private static FileStream Open(string name) => File.OpenRead(Sample(name));

    private static readonly AudioFormatReader Reader = new();

    // --- PCM WAV ---

    [Fact]
    public async Task Pcm_sample_reads_with_correct_properties()
    {
        await using var stream = Open("sample-pcm.wav");

        var facts = await Reader.ReadAsync(stream, CancellationToken.None);

        facts.Format.Should().Be(MediaFormat.PcmWav);
        facts.SampleRateHz.Should().Be(48_000);
        facts.Channels.Should().Be(2);
        facts.BitDepth.Should().Be(16);
        facts.BitRateKbps.Should().BeNull();
        // 5 s of 48 kHz/16-bit stereo — duration accurate within ±100 ms of nominal (SC-001).
        facts.DurationMs.Should().BeCloseTo(5_000, 100);
        facts.EmbeddedDescription.Should().BeNull();
    }

    // --- BWF ---

    [Fact]
    public async Task Bwf_sample_is_identified_by_its_bext_chunk_and_carries_the_description()
    {
        await using var stream = Open("sample-bwf.wav");

        var facts = await Reader.ReadAsync(stream, CancellationToken.None);

        facts.Format.Should().Be(MediaFormat.Bwf);
        facts.SampleRateHz.Should().Be(48_000);
        facts.Channels.Should().Be(2);
        facts.BitDepth.Should().Be(16);
        facts.DurationMs.Should().BeCloseTo(5_000, 100);
        facts.EmbeddedDescription.Should().Be("Mẫu âm thanh BWF – Đài phát thanh Việt Nam",
            "the bext Description feeds the default title, Vietnamese diacritics intact (FR-008)");
    }

    // --- MPEG-1 Layer II ---

    [Fact]
    public async Task Mp2_sample_reads_with_correct_properties()
    {
        await using var stream = Open("sample-mp2.mp2");

        var facts = await Reader.ReadAsync(stream, CancellationToken.None);

        facts.Format.Should().Be(MediaFormat.Mpeg1Layer2);
        facts.SampleRateHz.Should().Be(48_000);
        facts.Channels.Should().Be(2);
        facts.BitRateKbps.Should().Be(256);
        facts.BitDepth.Should().BeNull();
        // 209 frames × 24 ms = 5016 ms.
        facts.DurationMs.Should().BeCloseTo(5_016, 100);
    }

    [Fact]
    public async Task Mpeg_layers_other_than_mpeg1_layer2_are_unsupported()
    {
        // A Layer III (MP3) frame header: sync + MPEG-1 + Layer III bits. Content-based detection
        // must recognize the family but reject the flavor (clarified codec scope).
        var mp3Like = new byte[1024];
        mp3Like[0] = 0xFF; mp3Like[1] = 0xFB; mp3Like[2] = 0x90; mp3Like[3] = 0x04;
        using var stream = new MemoryStream(mp3Like);

        var act = () => Reader.ReadAsync(stream, CancellationToken.None);

        await act.Should().ThrowAsync<UnsupportedMediaFormatException>();
    }

    // --- Content-based detection (extension ignored) ---

    [Fact]
    public async Task Plain_text_behind_a_wav_name_is_rejected_as_unsupported()
    {
        await using var stream = Open("sample-fake.wav");

        var act = () => Reader.ReadAsync(stream, CancellationToken.None);

        await act.Should().ThrowAsync<UnsupportedMediaFormatException>(
            "detection judges content, never the file extension (FR-008)");
    }

    [Fact]
    public async Task Garbage_mp2_content_is_rejected_as_unsupported()
    {
        await using var stream = Open("sample-corrupt.mp2");

        var act = () => Reader.ReadAsync(stream, CancellationToken.None);

        await act.Should().ThrowAsync<UnsupportedMediaFormatException>();
    }

    [Fact]
    public async Task Truncated_wav_is_rejected_as_corrupt()
    {
        await using var stream = Open("sample-truncated.wav");

        var act = () => Reader.ReadAsync(stream, CancellationToken.None);

        await act.Should().ThrowAsync<CorruptMediaException>(
            "the data chunk declares more bytes than the file holds (FR-012)");
    }

    [Fact]
    public async Task Wav_with_a_non_pcm_codec_is_unsupported()
    {
        // Minimal RIFF/WAVE with fmt audioFormat = 0x0055 (MP3-in-WAV): structurally valid,
        // but outside the clarified codec scope.
        using var ms = new MemoryStream();
        using (var w = new BinaryWriter(ms, System.Text.Encoding.ASCII, leaveOpen: true))
        {
            w.Write("RIFF"u8); w.Write(4 + 8 + 16 + 8);
            w.Write("WAVE"u8);
            w.Write("fmt "u8); w.Write(16);
            w.Write((short)0x0055); w.Write((short)2); w.Write(48_000); w.Write(192_000);
            w.Write((short)4); w.Write((short)0);
            w.Write("data"u8); w.Write(0);
        }
        ms.Position = 0;

        var act = () => Reader.ReadAsync(ms, CancellationToken.None);

        await act.Should().ThrowAsync<UnsupportedMediaFormatException>();
    }
}
