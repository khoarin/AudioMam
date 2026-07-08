using System.Text.Json;
using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog;
using AudioMam.Application.Catalog.GetLanguages;
using AudioMam.Application.Catalog.UpdateFileMetadata;
using AudioMam.Domain;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;
using NSubstitute;
using Xunit;

namespace AudioMam.Tests.Application.Catalog;

/// <summary>
/// Sprint 11 T011 — UpdateFileMetadata orchestration with substituted ports (feature 018 US1):
/// server-side diff, no-op saves, reference validation, trashed refusal, rights, and the single
/// metadata_edited history entry per effective save. Written first (Principle VIII).
/// </summary>
public class UpdateFileMetadataTests
{
    private readonly IFileEntryRepository _files = Substitute.For<IFileEntryRepository>();
    private readonly IFolderRepository _folders = Substitute.For<IFolderRepository>();
    private readonly IFolderAccessEvaluator _access = Substitute.For<IFolderAccessEvaluator>();
    private readonly IReferenceDataReader _references = Substitute.For<IReferenceDataReader>();
    private readonly ILanguageReader _languages = Substitute.For<ILanguageReader>();
    private readonly IFileHistoryRepository _history = Substitute.For<IFileHistoryRepository>();
    private readonly IUnitOfWork _uow = Substitute.For<IUnitOfWork>();
    private static readonly DateTimeOffset Now = new(2026, 7, 7, 9, 0, 0, TimeSpan.Zero);

    private readonly Folder _folder;
    private readonly UserId _owner = UserId.New();
    private readonly FileEntry _file;

    public UpdateFileMetadataTests()
    {
        _folder = Folder.CreateRoot(FolderName.Create("Newsroom"), _owner, isPersonal: false);
        _folders.GetAsync(_folder.Id, Arg.Any<CancellationToken>()).Returns(_folder);

        _file = FileEntry.Create(
            _folder.Id, FileName.Create("Bản tin.wav"), _owner, FileTitle.Create("Tiêu đề gốc"),
            new GroupId(Guid.NewGuid()), new CategoryId(Guid.NewGuid()), new StatusId(Guid.NewGuid()));
        _files.GetIncludingDeletedAsync(_file.Id, Arg.Any<CancellationToken>()).Returns(_file);

        _references.GroupExistsAsync(Arg.Any<GroupId>(), Arg.Any<CancellationToken>()).Returns(true);
        _references.CategoryExistsAsync(Arg.Any<CategoryId>(), Arg.Any<CancellationToken>()).Returns(true);
        _languages.ExistsAsync(Arg.Any<LanguageId>(), Arg.Any<CancellationToken>()).Returns(true);
        _access.GetEffectiveRightsAsync(Arg.Any<UserId>(), Arg.Any<Folder>(), Arg.Any<CancellationToken>())
            .Returns(FolderAccessPolicy.FullRights);
    }

    private UpdateFileMetadataHandler Handler() => new(
        _files, _folders, _access, _references, _languages, _history, _uow,
        new FakeTimeProvider(Now));

    private UpdateFileMetadataCommand Command(
        string? title = "Tiêu đề gốc",
        string? description = null,
        Guid? language = null,
        IReadOnlyList<string>? keywords = null,
        Guid? actor = null)
        => new(_file.Id.Value, actor ?? _owner.Value, title, _file.GroupId.Value, _file.CategoryId.Value,
            description, Author: null, Editor: null, Source: null, language, AirAt: null, keywords ?? []);

    private sealed class FakeTimeProvider(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    [Fact]
    public async Task Save_applies_the_fields_and_appends_one_diff_entry()
    {
        FileHistoryEntry? appended = null;
        _history.AppendAsync(Arg.Do<FileHistoryEntry>(e => appended = e), Arg.Any<CancellationToken>())
            .Returns(Task.CompletedTask);

        var dto = await Handler().ExecuteAsync(
            Command(title: "Bản tin buổi sáng", description: "Phóng sự", keywords: ["thời sự"]),
            CancellationToken.None);

        dto.Title.Should().Be("Bản tin buổi sáng");
        dto.Description.Should().Be("Phóng sự");
        dto.Keywords.Should().BeEquivalentTo("thời sự");
        await _files.Received(1).UpdateMetadataAsync(_file, Arg.Any<CancellationToken>());
        await _uow.Received(1).SaveChangesAsync(Arg.Any<CancellationToken>());

        appended!.Kind.Should().Be(FileHistoryKind.MetadataEdited);
        appended.FileId.Should().Be(_file.Id);
        appended.ActorId.Should().Be(_owner);
        appended.OccurredAt.Should().Be(Now);
        using var detail = JsonDocument.Parse(appended.Detail);
        var fields = detail.RootElement.GetProperty("changes").EnumerateArray()
            .Select(c => c.GetProperty("field").GetString()).ToList();
        fields.Should().BeEquivalentTo("title", "description", "keywords");
        var title = detail.RootElement.GetProperty("changes").EnumerateArray()
            .Single(c => c.GetProperty("field").GetString() == "title");
        title.GetProperty("previous").GetString().Should().Be("Tiêu đề gốc");
        title.GetProperty("new").GetString().Should().Be("Bản tin buổi sáng");
    }

    [Fact]
    public async Task Identical_save_is_a_no_op_with_no_history_entry()
    {
        var dto = await Handler().ExecuteAsync(Command(), CancellationToken.None);

        dto.Title.Should().Be("Tiêu đề gốc");
        await _files.DidNotReceive().UpdateMetadataAsync(Arg.Any<FileEntry>(), Arg.Any<CancellationToken>());
        await _history.DidNotReceive().AppendAsync(Arg.Any<FileHistoryEntry>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Unknown_group_category_or_language_is_rejected_and_nothing_is_stored()
    {
        var unknown = Guid.NewGuid();
        _languages.ExistsAsync(new LanguageId(unknown), Arg.Any<CancellationToken>()).Returns(false);

        await FluentActions.Awaiting(() => Handler().ExecuteAsync(
                Command(language: unknown), CancellationToken.None))
            .Should().ThrowAsync<UnknownReferenceException>();
        await _files.DidNotReceive().UpdateMetadataAsync(Arg.Any<FileEntry>(), Arg.Any<CancellationToken>());
        await _history.DidNotReceive().AppendAsync(Arg.Any<FileHistoryEntry>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Trashed_file_is_refused()
    {
        _file.MarkDeleted(Now);

        await FluentActions.Awaiting(() => Handler().ExecuteAsync(
                Command(title: "Mới"), CancellationToken.None))
            .Should().ThrowAsync<FileTrashedException>();
    }

    [Fact]
    public async Task Missing_file_or_a_link_id_reads_as_not_found()
    {
        // Links are not addressable here (FR-011): a link id simply does not resolve to a file row.
        var linkId = Guid.NewGuid();

        await FluentActions.Awaiting(() => Handler().ExecuteAsync(
                Command() with { FileId = linkId }, CancellationToken.None))
            .Should().ThrowAsync<FileEntryNotFoundException>();
    }

    [Fact]
    public async Task Non_owner_without_write_right_is_denied_without_changes()
    {
        var actor = UserId.New();
        _access.GetEffectiveRightsAsync(actor, _folder, Arg.Any<CancellationToken>())
            .Returns(new HashSet<AccessRight> { AccessRight.Browse, AccessRight.Read });

        await FluentActions.Awaiting(() => Handler().ExecuteAsync(
                Command(title: "Mới", actor: actor.Value), CancellationToken.None))
            .Should().ThrowAsync<AccessDeniedException>();
        await _files.DidNotReceive().UpdateMetadataAsync(Arg.Any<FileEntry>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Invalid_field_value_is_a_domain_validation_failure()
    {
        await FluentActions.Awaiting(() => Handler().ExecuteAsync(
                Command(description: new string('x', 2001)), CancellationToken.None))
            .Should().ThrowAsync<DomainException>();
        await _files.DidNotReceive().UpdateMetadataAsync(Arg.Any<FileEntry>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task GetLanguages_lists_the_seeded_pick_list()
    {
        var vi = new Language(new LanguageId(Guid.NewGuid()), "vi", "Tiếng Việt");
        var en = new Language(new LanguageId(Guid.NewGuid()), "en", "English");
        _languages.ListAsync(Arg.Any<CancellationToken>()).Returns([vi, en]);

        var dtos = await new GetLanguagesHandler(_languages).ExecuteAsync(CancellationToken.None);

        dtos.Should().HaveCount(2);
        dtos.Should().ContainSingle(l => l.Code == "vi" && l.Name == "Tiếng Việt");
    }
}
