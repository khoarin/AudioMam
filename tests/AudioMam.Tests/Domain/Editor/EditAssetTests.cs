using AudioMam.Domain;
using AudioMam.Domain.Editor;
using AudioMam.Domain.Editor.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Domain.Editor;

/// <summary>
/// Sprint 22 US2 (T021): <see cref="EditAsset"/> — an owner-scoped, editor-internal rendered asset
/// (a merge bounce). Immutable facts, validated at creation; NOT a catalog file (no folder, no
/// metadata, no browse/search — spec 032 clarification Q2). Bytes live in the media store keyed by
/// the asset id; this aggregate carries only the facts the editor needs to schedule playback.
/// </summary>
public class EditAssetTests
{
    private static readonly UserId Owner = new(Guid.NewGuid());
    private static readonly DateTimeOffset Now = DateTimeOffset.Parse("2026-07-13T10:00:00+00:00");

    [Fact]
    public void Create_captures_the_rendered_facts_immutably()
    {
        var asset = EditAsset.Create(Owner, "pcm_wav", durationMs: 1_000, sampleRateHz: 48_000,
            channels: 2, bitDepth: 16, sizeBytes: 192_044, now: Now);

        asset.Id.Value.Should().NotBeEmpty();
        asset.OwnerId.Should().Be(Owner);
        asset.Format.Should().Be("pcm_wav");
        asset.DurationMs.Should().Be(1_000);
        asset.SampleRateHz.Should().Be(48_000);
        asset.Channels.Should().Be(2);
        asset.BitDepth.Should().Be(16);
        asset.SizeBytes.Should().Be(192_044);
        asset.CreatedAt.Should().Be(Now);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    public void Create_rejects_a_non_positive_size(long sizeBytes)
    {
        var act = () => EditAsset.Create(Owner, "pcm_wav", 1_000, 48_000, 1, 16, sizeBytes, Now);
        act.Should().Throw<DomainException>();
    }

    [Fact]
    public void Create_rejects_a_size_beyond_the_2_GiB_media_cap()
    {
        var act = () => EditAsset.Create(Owner, "pcm_wav", 1_000, 48_000, 1, 16, EditAsset.MaxSizeBytes + 1, Now);
        act.Should().Throw<DomainException>();
    }

    [Theory]
    [InlineData(0, 1)] // sample rate must be positive
    [InlineData(48_000, 0)] // channels must be positive
    public void Create_rejects_impossible_audio_facts(int sampleRateHz, int channels)
    {
        var act = () => EditAsset.Create(Owner, "pcm_wav", 1_000, sampleRateHz, channels, 16, 100, Now);
        act.Should().Throw<DomainException>();
    }

    [Fact]
    public void Create_rejects_a_negative_duration()
    {
        var act = () => EditAsset.Create(Owner, "pcm_wav", -1, 48_000, 1, 16, 100, Now);
        act.Should().Throw<DomainException>();
    }

    [Fact]
    public void Reconstitute_round_trips_persisted_state()
    {
        var id = EditAssetId.New();
        var asset = EditAsset.Reconstitute(id, Owner, "pcm_wav", 2_500, 44_100, 1, null, 220_544, Now);

        asset.Id.Should().Be(id);
        asset.BitDepth.Should().BeNull();
        asset.DurationMs.Should().Be(2_500);
    }
}
