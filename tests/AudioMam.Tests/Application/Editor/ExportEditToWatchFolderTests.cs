using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog;
using AudioMam.Application.Editor.ExportEditToWatchFolder;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Editor;
using AudioMam.Domain.Editor.Ports;
using AudioMam.Domain.Editor.ValueObjects;
using AudioMam.Domain.Identity;
using AudioMam.Tests.Catalog;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Application.Editor;

/// <summary>
/// Feature 029 US2 (T017): the watch-folder export handler. Reuses the feature-019 transcoder + sink
/// (faked): fail-fast before transcoding, atomic unique-named pair, and an <c>Exported</c> audit on
/// the saved edit — appended only when the edit is owned, skipped (best-effort) otherwise.
/// </summary>
public class ExportEditToWatchFolderTests
{
    private sealed class FakeUnitOfWork : IUnitOfWork
    {
        public int Saves { get; private set; }
        public Task SaveChangesAsync(CancellationToken ct) { Saves++; return Task.CompletedTask; }
    }

    private sealed class FakeEditRepo(Edit? edit) : IEditRepository
    {
        public Task<Edit?> GetAsync(UserId owner, EditId id, CancellationToken ct)
            => Task.FromResult(edit is not null && edit.OwnerId == owner && edit.Id == id ? edit : null);

        public Task<IReadOnlyList<Edit>> ListAsync(UserId o, CancellationToken ct) => throw new NotImplementedException();
        public Task<int> CountAsync(UserId o, CancellationToken ct) => throw new NotImplementedException();
        public Task<Edit?> FindByNameAsync(UserId o, string k, CancellationToken ct) => throw new NotImplementedException();
        public Task<bool> ExistsWithNameAsync(UserId o, string k, EditId e, CancellationToken ct) => throw new NotImplementedException();
        public Task AddAsync(Edit e, CancellationToken ct) => throw new NotImplementedException();
        public Task UpdateAsync(Edit e, CancellationToken ct) => throw new NotImplementedException();
        public Task DeleteAsync(UserId o, EditId id, CancellationToken ct) => throw new NotImplementedException();
    }

    private sealed class FakeEditHistoryRepo : IEditHistoryRepository
    {
        public List<EditHistoryEntry> Appended { get; } = [];
        public Task AppendAsync(EditHistoryEntry entry, CancellationToken ct) { Appended.Add(entry); return Task.CompletedTask; }
        public Task<IReadOnlyList<EditHistoryEntry>> ListAsync(UserId o, EditId e, CancellationToken ct) => throw new NotImplementedException();
    }

    private static Stream Master() => new MemoryStream([1, 2, 3, 4]);

    private static Edit OwnedEdit(UserId owner, EditId id) =>
        Edit.Reconstitute(id, owner, EditName.Create("My Edit"), EditDocument.Create("{}"),
            DateTimeOffset.UtcNow, DateTimeOffset.UtcNow);

    private static (ExportEditToWatchFolderHandler Handler, FakeWatchFolderExportStore Store,
        FakeAudioTranscoder Transcoder, FakeEditHistoryRepo History, FakeUnitOfWork Uow) Build(Edit? edit = null)
    {
        var store = new FakeWatchFolderExportStore();
        var transcoder = new FakeAudioTranscoder();
        var history = new FakeEditHistoryRepo();
        var uow = new FakeUnitOfWork();
        var handler = new ExportEditToWatchFolderHandler(store, transcoder, new FakeEditRepo(edit), history, uow, TimeProvider.System);
        return (handler, store, transcoder, history, uow);
    }

    [Fact]
    public async Task Writes_a_unique_named_pair_in_the_chosen_format()
    {
        var (handler, store, transcoder, _, _) = Build();

        var result = await handler.ExecuteAsync(
            new ExportEditToWatchFolderCommand(Master(), "Bản dựng", TranscodeFormat.BroadcastWav, null, Guid.NewGuid()),
            CancellationToken.None);

        transcoder.LastTarget.Should().Be(TranscodeFormat.BroadcastWav);
        result.Format.Should().Be("bwf");
        store.Written.Should().ContainSingle();
        store.Written[0].BaseName.Should().StartWith("Bản dựng-").And.Be(result.ExportedAs);
        store.Written[0].MediaExtension.Should().Be("wav");
        store.Written[0].Xml.Should().Contain("<Name>Bản dựng</Name>");
    }

    [Fact]
    public async Task Fails_fast_on_an_unwritable_sink_before_transcoding()
    {
        var (handler, store, transcoder, _, _) = Build();
        store.FailAvailability = true;

        var act = () => handler.ExecuteAsync(
            new ExportEditToWatchFolderCommand(Master(), "x", TranscodeFormat.Mp3, null, Guid.NewGuid()), CancellationToken.None);

        await act.Should().ThrowAsync<ExportSinkUnavailableException>();
        transcoder.LastTarget.Should().BeNull(); // never transcoded
        store.Written.Should().BeEmpty();
    }

    [Fact]
    public async Task Records_an_audit_on_the_saved_edit_when_owned()
    {
        var owner = new UserId(Guid.NewGuid());
        var id = EditId.New();
        var (handler, _, _, history, uow) = Build(OwnedEdit(owner, id));

        var result = await handler.ExecuteAsync(
            new ExportEditToWatchFolderCommand(Master(), "My Edit", TranscodeFormat.Mp3, id.Value, owner.Value),
            CancellationToken.None);

        history.Appended.Should().ContainSingle();
        history.Appended[0].EditId.Should().Be(id);
        history.Appended[0].Kind.Should().Be(EditHistoryKind.Exported);
        history.Appended[0].Detail.Should().Contain("mp3").And.Contain(result.ExportedAs);
        uow.Saves.Should().Be(1);
    }

    [Fact]
    public async Task Skips_the_audit_when_the_edit_is_unsaved()
    {
        var (handler, store, _, history, uow) = Build();

        await handler.ExecuteAsync(
            new ExportEditToWatchFolderCommand(Master(), "x", TranscodeFormat.Mp3, null, Guid.NewGuid()), CancellationToken.None);

        store.Written.Should().ContainSingle(); // still delivered
        history.Appended.Should().BeEmpty();
        uow.Saves.Should().Be(0);
    }

    [Fact]
    public async Task Skips_the_audit_when_the_edit_is_not_owned()
    {
        var owner = new UserId(Guid.NewGuid());
        var (handler, _, _, history, _) = Build(OwnedEdit(owner, EditId.New()));

        // A different editId than the owned one → GetAsync returns null → no audit.
        await handler.ExecuteAsync(
            new ExportEditToWatchFolderCommand(Master(), "x", TranscodeFormat.Mp3, Guid.NewGuid(), owner.Value), CancellationToken.None);

        history.Appended.Should().BeEmpty();
    }

    [Fact]
    public async Task Surfaces_a_transcode_failure_without_writing()
    {
        var (handler, store, _, _, _) = Build();

        var transcoder = new FakeAudioTranscoder { FailNext = true };
        var failing = new ExportEditToWatchFolderHandler(store, transcoder, new FakeEditRepo(null), new FakeEditHistoryRepo(), new FakeUnitOfWork(), TimeProvider.System);

        var act = () => failing.ExecuteAsync(
            new ExportEditToWatchFolderCommand(Master(), "x", TranscodeFormat.Mp3, null, Guid.NewGuid()), CancellationToken.None);

        await act.Should().ThrowAsync<TranscodeFailedException>();
        store.Written.Should().BeEmpty();
    }
}
