using AudioMam.Application.Catalog;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Infrastructure.Media;
using FluentAssertions;

namespace AudioMam.Tests.Infrastructure.Media;

/// <summary>
/// Sprint 9 T027 (US2) — the filesystem media store: stage → atomic commit under the blob layout,
/// discard, size-limit enforcement while streaming, ranged reads, and the startup orphan sweep
/// (research §1; FR-010/FR-012/FR-013). Written first (Principle VIII).
/// </summary>
public sealed class FileSystemMediaStoreTests : IDisposable
{
    private readonly string _root = Path.Combine(
        Path.GetTempPath(), "audiomam-media-tests", Guid.NewGuid().ToString("N"));

    private FileSystemMediaStore NewStore() => new(new MediaStoreOptions(_root));

    private static MemoryStream Bytes(int count)
    {
        var data = new byte[count];
        for (var i = 0; i < count; i++) data[i] = (byte)(i % 251);
        return new MemoryStream(data);
    }

    public void Dispose()
    {
        if (Directory.Exists(_root)) Directory.Delete(_root, recursive: true);
    }

    [Fact]
    public async Task Stage_then_commit_lands_the_exact_bytes_under_the_blob_layout()
    {
        var store = NewStore();
        var fileId = FileId.New();
        using var content = Bytes(10_000);

        var handle = await store.StageAsync(content, maxBytes: 1_000_000, CancellationToken.None);
        handle.Length.Should().Be(10_000);
        await store.CommitAsync(handle, fileId, CancellationToken.None);

        var blob = await store.OpenReadAsync(fileId, CancellationToken.None);
        blob.Should().NotBeNull();
        blob!.Length.Should().Be(10_000);
        using var ms = new MemoryStream();
        await blob.Content.CopyToAsync(ms);
        await blob.Content.DisposeAsync();
        ms.ToArray().Should().Equal(Bytes(10_000).ToArray(), "stored media is the original, unaltered source");

        // Layout: {root}/{first-2-hex-of-id}/{id}.bin; nothing remains staged.
        var expected = Path.Combine(_root, fileId.Value.ToString("N")[..2], $"{fileId.Value:N}.bin");
        File.Exists(expected).Should().BeTrue();
        Directory.GetFiles(Path.Combine(_root, "tmp")).Should().BeEmpty();
    }

    [Fact]
    public async Task Staging_over_the_byte_limit_throws_and_leaves_nothing_behind()
    {
        var store = NewStore();
        using var content = Bytes(10_000);

        var act = () => store.StageAsync(content, maxBytes: 9_999, CancellationToken.None);

        await act.Should().ThrowAsync<MediaTooLargeException>();
        Directory.GetFiles(Path.Combine(_root, "tmp")).Should().BeEmpty("no partial state (FR-012)");
    }

    [Fact]
    public async Task Discard_removes_the_staged_upload_and_is_idempotent()
    {
        var store = NewStore();
        using var content = Bytes(100);
        var handle = await store.StageAsync(content, maxBytes: 1_000, CancellationToken.None);

        await store.DiscardAsync(handle);
        await store.DiscardAsync(handle);

        Directory.GetFiles(Path.Combine(_root, "tmp")).Should().BeEmpty();
    }

    [Fact]
    public async Task Staged_content_can_be_reopened_for_parsing()
    {
        var store = NewStore();
        using var content = Bytes(500);
        var handle = await store.StageAsync(content, maxBytes: 1_000, CancellationToken.None);

        await using var staged = await store.OpenStagedAsync(handle, CancellationToken.None);

        staged.CanSeek.Should().BeTrue("parsers need a seekable stream");
        staged.Length.Should().Be(500);
    }

    [Fact]
    public async Task OpenRead_returns_null_for_an_entry_without_media_and_delete_is_idempotent()
    {
        var store = NewStore();
        var missing = FileId.New();

        (await store.OpenReadAsync(missing, CancellationToken.None)).Should().BeNull();
        await store.DeleteAsync(missing, CancellationToken.None);
    }

    [Fact]
    public async Task Delete_removes_a_committed_blob()
    {
        var store = NewStore();
        var fileId = FileId.New();
        using var content = Bytes(100);
        var handle = await store.StageAsync(content, maxBytes: 1_000, CancellationToken.None);
        await store.CommitAsync(handle, fileId, CancellationToken.None);

        await store.DeleteAsync(fileId, CancellationToken.None);

        (await store.OpenReadAsync(fileId, CancellationToken.None)).Should().BeNull();
    }

    [Fact]
    public async Task Sweep_removes_only_stale_staging_files()
    {
        var store = NewStore();
        using var c1 = Bytes(10);
        using var c2 = Bytes(10);
        var stale = await store.StageAsync(c1, maxBytes: 100, CancellationToken.None);
        var fresh = await store.StageAsync(c2, maxBytes: 100, CancellationToken.None);
        // Age the first staging file artificially.
        var staleFile = Directory.GetFiles(Path.Combine(_root, "tmp"))
            .Single(f => f.Contains(stale.Token, StringComparison.OrdinalIgnoreCase));
        File.SetLastWriteTimeUtc(staleFile, DateTime.UtcNow.AddHours(-48));

        var removed = await store.SweepOrphansAsync(TimeSpan.FromHours(24), CancellationToken.None);

        removed.Should().Be(1);
        Directory.GetFiles(Path.Combine(_root, "tmp"))
            .Should().ContainSingle(f => f.Contains(fresh.Token, StringComparison.OrdinalIgnoreCase));
    }
}
