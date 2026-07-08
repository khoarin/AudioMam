using AudioMam.Domain;
using AudioMam.Domain.Catalog.ValueObjects;
using FluentAssertions;

namespace AudioMam.Tests.Domain.Catalog;

/// <summary>
/// Sprint 9 T006 — MediaFormat closed set + MediaInfo invariants (data-model.md). Written first
/// (Principle VIII); MediaFormat/MediaInfo do not exist yet when this file is authored.
/// </summary>
public sealed class MediaInfoTests
{
    private static MediaInfo Pcm(
        long durationMs = 5_000, int rate = 48_000, short channels = 2, short? bitDepth = 16,
        long size = 960_044, string source = "sample-pcm.wav")
        => MediaInfo.Create(MediaFormat.PcmWav, durationMs, rate, channels, bitDepth, null, size, source);

    // --- MediaFormat: closed set + wire values (contract: pcm_wav | bwf | mpeg1_layer2) ---

    [Fact]
    public void MediaFormat_exposes_exactly_the_three_supported_formats()
        => MediaFormat.All.Select(f => f.Wire).Should().BeEquivalentTo("pcm_wav", "bwf", "mpeg1_layer2");

    [Theory]
    [InlineData("pcm_wav")]
    [InlineData("bwf")]
    [InlineData("mpeg1_layer2")]
    public void MediaFormat_round_trips_through_its_wire_value(string wire)
        => MediaFormat.FromWire(wire).Wire.Should().Be(wire);

    [Theory]
    [InlineData("mp3")]
    [InlineData("")]
    [InlineData("PCM_WAV")]
    public void MediaFormat_rejects_values_outside_the_closed_set(string wire)
    {
        var act = () => MediaFormat.FromWire(wire);
        act.Should().Throw<DomainException>();
    }

    // --- MediaInfo: numeric invariants ---

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    public void Duration_must_be_positive(long durationMs)
    {
        var act = () => Pcm(durationMs: durationMs);
        act.Should().Throw<DomainException>().WithMessage("*duration*");
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-48_000)]
    public void Sample_rate_must_be_positive(int rate)
    {
        var act = () => Pcm(rate: rate);
        act.Should().Throw<DomainException>().WithMessage("*sample rate*");
    }

    [Theory]
    [InlineData((short)0)]
    [InlineData((short)-1)]
    public void Channels_must_be_at_least_one(short channels)
    {
        var act = () => Pcm(channels: channels);
        act.Should().Throw<DomainException>().WithMessage("*channel*");
    }

    [Fact]
    public void Size_must_be_positive()
    {
        var act = () => Pcm(size: 0);
        act.Should().Throw<DomainException>().WithMessage("*size*");
    }

    [Fact]
    public void Size_may_not_exceed_the_two_gibibyte_upload_limit()
    {
        var act = () => Pcm(size: MediaInfo.MaxSizeBytes + 1);
        act.Should().Throw<DomainException>().WithMessage("*size*");

        var atLimit = Pcm(size: MediaInfo.MaxSizeBytes);
        atLimit.SizeBytes.Should().Be(MediaInfo.MaxSizeBytes);
    }

    // --- MediaInfo: format-conditional fields (bit depth XOR bit rate, per data-model.md) ---

    [Fact]
    public void Pcm_and_bwf_require_bit_depth_and_forbid_bit_rate()
    {
        var missingDepth = () => MediaInfo.Create(
            MediaFormat.Bwf, 5_000, 48_000, 2, bitDepth: null, bitRateKbps: null, 960_654, "sample-bwf.wav");
        missingDepth.Should().Throw<DomainException>().WithMessage("*bit depth*");

        var withRate = () => MediaInfo.Create(
            MediaFormat.PcmWav, 5_000, 48_000, 2, bitDepth: 16, bitRateKbps: 256, 960_044, "sample-pcm.wav");
        withRate.Should().Throw<DomainException>().WithMessage("*bit rate*");
    }

    [Fact]
    public void Mpeg1_layer2_requires_bit_rate_and_forbids_bit_depth()
    {
        var missingRate = () => MediaInfo.Create(
            MediaFormat.Mpeg1Layer2, 5_016, 48_000, 2, bitDepth: null, bitRateKbps: null, 160_512, "sample-mp2.mp2");
        missingRate.Should().Throw<DomainException>().WithMessage("*bit rate*");

        var withDepth = () => MediaInfo.Create(
            MediaFormat.Mpeg1Layer2, 5_016, 48_000, 2, bitDepth: 16, bitRateKbps: 256, 160_512, "sample-mp2.mp2");
        withDepth.Should().Throw<DomainException>().WithMessage("*bit depth*");
    }

    // --- MediaInfo: source file name ---

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void Source_file_name_is_required(string? source)
    {
        var act = () => Pcm(source: source!);
        act.Should().Throw<DomainException>().WithMessage("*source*");
    }

    [Fact]
    public void Source_file_name_is_bounded_at_255_characters()
    {
        var act = () => Pcm(source: new string('a', 256));
        act.Should().Throw<DomainException>().WithMessage("*source*");
    }

    [Fact]
    public void Vietnamese_source_file_names_are_preserved_verbatim()
        => Pcm(source: "Ghi âm sáng thứ hai.wav").SourceFileName.Should().Be("Ghi âm sáng thứ hai.wav");

    // --- Value semantics ---

    [Fact]
    public void MediaInfo_compares_by_value()
        => Pcm().Should().Be(Pcm());
}
