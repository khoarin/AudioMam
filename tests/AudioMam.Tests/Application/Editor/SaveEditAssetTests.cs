using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog;
using AudioMam.Application.Catalog.ImportFile;
using AudioMam.Application.Editor;
using AudioMam.Application.Editor.GetEditAssetMedia;
using AudioMam.Application.Editor.SaveEditAsset;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Editor;
using AudioMam.Domain.Editor.Ports;
using AudioMam.Domain.Editor.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;
using NSubstitute;
using Xunit;

namespace AudioMam.Tests.Application.Editor;

/// <summary>
/// Sprint 22 US2 (T022): the edit-asset handlers. <see cref="SaveEditAssetHandler"/> follows the
/// import discipline — stage (size-capped) → read format facts → asset row + blob committed before
/// the transaction, compensated on failure; every failure path discards the staging.
/// <see cref="GetEditAssetMediaHandler"/> streams owner-scoped only.
/// </summary>
public class SaveEditAssetTests
{
    private static readonly Guid OwnerGuid = Guid.NewGuid();

    private readonly IMediaStore _mediaStore = Substitute.For<IMediaStore>();
    private readonly IAudioFormatReader _formatReader = Substitute.For<IAudioFormatReader>();
    private readonly IEditAssetRepository _assets = Substitute.For<IEditAssetRepository>();
    private readonly IUnitOfWork _uow = Substitute.For<IUnitOfWork>();
    private readonly MediaLimits _limits = new(MaxUploadBytes: 2_147_483_648);

    private SaveEditAssetHandler Handler() =>
        new(_mediaStore, _formatReader, _assets, _limits, _uow, TimeProvider.System);

    private static AudioFormatFacts WavFacts() =>
        new(MediaFormat.PcmWav, DurationMs: 1_000, SampleRateHz: 48_000, Channels: 2,
            BitDepth: 16, BitRateKbps: null, EmbeddedDescription: null);

    private void SetUpStaging(long length)
    {
        var handle = new MediaStagingHandle("token", length);
        _mediaStore.StageAsync(Arg.Any<Stream>(), _limits.MaxUploadBytes, Arg.Any<CancellationToken>())
            .Returns(handle);
        _mediaStore.OpenStagedAsync(handle, Arg.Any<CancellationToken>())
            .Returns(new MemoryStream([1, 2, 3]));
        _formatReader.ReadAsync(Arg.Any<Stream>(), Arg.Any<CancellationToken>())
            .Returns(WavFacts());
    }

    [Fact]
    public async Task Save_stages_reads_facts_and_commits_the_blob_under_the_asset_id()
    {
        SetUpStaging(length: 192_044);

        var dto = await Handler().ExecuteAsync(
            new SaveEditAssetCommand(OwnerGuid, new MemoryStream()), CancellationToken.None);

        dto.DurationMs.Should().Be(1_000);
        dto.SampleRateHz.Should().Be(48_000);
        dto.Channels.Should().Be(2);
        dto.SizeBytes.Should().Be(192_044);
        await _assets.Received(1).AddAsync(
            Arg.Is<EditAsset>(a => a.OwnerId == new UserId(OwnerGuid) && a.SizeBytes == 192_044),
            Arg.Any<CancellationToken>());
        await _mediaStore.Received(1).CommitAsync(
            Arg.Any<MediaStagingHandle>(), new FileId(dto.Id), Arg.Any<CancellationToken>());
        await _uow.Received(1).SaveChangesAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Save_discards_the_staging_when_the_master_is_unreadable()
    {
        SetUpStaging(length: 10);
        _formatReader.ReadAsync(Arg.Any<Stream>(), Arg.Any<CancellationToken>())
            .Returns<Task<AudioFormatFacts>>(_ => throw new UnsupportedMediaFormatException());

        var act = () => Handler().ExecuteAsync(
            new SaveEditAssetCommand(OwnerGuid, new MemoryStream()), CancellationToken.None);

        await act.Should().ThrowAsync<UnsupportedMediaFormatException>();
        await _mediaStore.Received(1).DiscardAsync(Arg.Any<MediaStagingHandle>());
        await _assets.DidNotReceive().AddAsync(Arg.Any<EditAsset>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Save_deletes_the_promoted_blob_when_the_transaction_fails()
    {
        SetUpStaging(length: 10);
        _uow.SaveChangesAsync(Arg.Any<CancellationToken>())
            .Returns<Task>(_ => throw new InvalidOperationException("db down"));

        var act = () => Handler().ExecuteAsync(
            new SaveEditAssetCommand(OwnerGuid, new MemoryStream()), CancellationToken.None);

        await act.Should().ThrowAsync<InvalidOperationException>();
        await _mediaStore.Received(1).DeleteAsync(Arg.Any<FileId>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task GetMedia_streams_an_owned_asset()
    {
        var asset = EditAsset.Create(new UserId(OwnerGuid), "pcm_wav", 1_000, 48_000, 1, 16, 3, DateTimeOffset.UtcNow);
        _assets.GetAsync(asset.Id, new UserId(OwnerGuid), Arg.Any<CancellationToken>()).Returns(asset);
        _mediaStore.OpenReadAsync(new FileId(asset.Id.Value), Arg.Any<CancellationToken>())
            .Returns(new MediaBlob(new MemoryStream([9, 9, 9]), 3));

        var media = await new GetEditAssetMediaHandler(_assets, _mediaStore)
            .ExecuteAsync(new GetEditAssetMediaQuery(asset.Id.Value, OwnerGuid), CancellationToken.None);

        media.Length.Should().Be(3);
        media.ContentType.Should().Be("audio/wav");
    }

    [Fact]
    public async Task GetMedia_refuses_a_foreign_or_missing_asset()
    {
        _assets.GetAsync(Arg.Any<EditAssetId>(), Arg.Any<UserId>(), Arg.Any<CancellationToken>())
            .Returns((EditAsset?)null);

        var act = () => new GetEditAssetMediaHandler(_assets, _mediaStore)
            .ExecuteAsync(new GetEditAssetMediaQuery(Guid.NewGuid(), OwnerGuid), CancellationToken.None);

        await act.Should().ThrowAsync<EditAssetNotFoundException>();
    }
}
