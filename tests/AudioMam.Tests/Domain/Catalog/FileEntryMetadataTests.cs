using AudioMam.Domain;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;

namespace AudioMam.Tests.Domain.Catalog;

/// <summary>
/// Sprint 11 T005 — AM metadata value objects and the FileEntry mutations they feed
/// (feature 018 FR-002/FR-005, data-model §1–§2). Written first (Principle VIII).
/// </summary>
public sealed class FileEntryMetadataTests
{
    private static readonly FolderId Folder = new(Guid.NewGuid());
    private static readonly UserId Owner = new(Guid.NewGuid());
    private static readonly GroupId Group = new(Guid.NewGuid());
    private static readonly CategoryId Category = new(Guid.NewGuid());
    private static readonly StatusId Status = new(Guid.NewGuid());

    private static FileEntry NewEntry() => FileEntry.Create(
        Folder, FileName.Create("Bản tin.wav"), Owner, FileTitle.Create("Tiêu đề gốc"),
        Group, Category, Status);

    private static void Update(
        FileEntry entry,
        FileTitle? title = null,
        MetadataText? description = null,
        IReadOnlyList<Keyword>? keywords = null)
        => entry.UpdateMetadata(
            title, entry.GroupId, entry.CategoryId,
            description, author: null, editor: null, source: null,
            language: null, airAt: null, keywords: keywords ?? []);

    // --- MetadataText ---

    [Fact]
    public void MetadataText_trims_normalizes_and_round_trips_Vietnamese()
    {
        var text = MetadataText.Create("  Phóng sự thời sự buổi sáng  ", "Description", MetadataText.DescriptionMaxLength);

        text!.Value.Should().Be("Phóng sự thời sự buổi sáng");
    }

    [Fact]
    public void MetadataText_is_null_on_blank_input()
    {
        MetadataText.Create(null, "Author", MetadataText.ShortMaxLength).Should().BeNull();
        MetadataText.Create("   ", "Author", MetadataText.ShortMaxLength).Should().BeNull();
    }

    [Fact]
    public void MetadataText_rejects_over_length_values_with_the_field_name()
    {
        var act = () => MetadataText.Create(new string('a', 201), "Author", MetadataText.ShortMaxLength);

        act.Should().Throw<DomainException>().WithMessage("*Author*200*");
    }

    [Fact]
    public void MetadataText_description_bound_is_2000()
    {
        MetadataText.Create(new string('a', 2000), "Description", MetadataText.DescriptionMaxLength)
            .Should().NotBeNull();

        var act = () => MetadataText.Create(new string('a', 2001), "Description", MetadataText.DescriptionMaxLength);
        act.Should().Throw<DomainException>().WithMessage("*Description*2000*");
    }

    // --- Keyword ---

    [Fact]
    public void Keyword_requires_a_non_blank_value_and_bounds_length()
    {
        var blank = () => Keyword.Create("   ");
        blank.Should().Throw<DomainException>();

        var overlong = () => Keyword.Create(new string('k', 101));
        overlong.Should().Throw<DomainException>().WithMessage("*100*");
    }

    [Fact]
    public void Keyword_comparison_key_is_case_insensitive_and_diacritic_exact()
    {
        // Same normalized key regardless of case; different diacritics stay different terms
        // (the catalog's name_key convention).
        Keyword.Create("Thời Sự").ComparisonKey.Should().Be(Keyword.Create("thời sự").ComparisonKey);
        Keyword.Create("thoi su").ComparisonKey.Should().NotBe(Keyword.Create("thời sự").ComparisonKey);
    }

    // --- AirTime ---

    [Fact]
    public void AirTime_normalizes_to_UTC_preserving_the_instant()
    {
        var local = new DateTimeOffset(2026, 7, 8, 6, 0, 0, TimeSpan.FromHours(7));

        var air = AirTime.Create(local);

        air.Value.Offset.Should().Be(TimeSpan.Zero);
        air.Value.Should().Be(local);
    }

    // --- FileEntry.UpdateMetadata ---

    [Fact]
    public void UpdateMetadata_applies_the_full_editable_set()
    {
        var entry = NewEntry();
        var newGroup = new GroupId(Guid.NewGuid());
        var newCategory = new CategoryId(Guid.NewGuid());
        var language = new LanguageId(Guid.NewGuid());
        var air = AirTime.Create(new DateTimeOffset(2026, 7, 8, 6, 0, 0, TimeSpan.FromHours(7)));
        var keywords = new[] { Keyword.Create("thời sự"), Keyword.Create("sáng") };

        entry.UpdateMetadata(
            FileTitle.Create("Bản tin buổi sáng"), newGroup, newCategory,
            MetadataText.Create("Phóng sự", "Description", MetadataText.DescriptionMaxLength),
            MetadataText.Create("Nguyễn Văn A", "Author", MetadataText.ShortMaxLength),
            MetadataText.Create("Trần B", "Editor", MetadataText.ShortMaxLength),
            MetadataText.Create("TTXVN", "Source", MetadataText.ShortMaxLength),
            language, air, keywords);

        entry.Title!.Value.Should().Be("Bản tin buổi sáng");
        entry.GroupId.Should().Be(newGroup);
        entry.CategoryId.Should().Be(newCategory);
        entry.Description!.Value.Should().Be("Phóng sự");
        entry.Author!.Value.Should().Be("Nguyễn Văn A");
        entry.Editor!.Value.Should().Be("Trần B");
        entry.Source!.Value.Should().Be("TTXVN");
        entry.LanguageId.Should().Be(language);
        entry.AirAt.Should().Be(air);
        entry.Keywords.Should().BeEquivalentTo(keywords);
    }

    [Fact]
    public void UpdateMetadata_can_clear_optional_fields()
    {
        var entry = NewEntry();
        Update(entry, description: MetadataText.Create("x", "Description", MetadataText.DescriptionMaxLength));

        Update(entry); // everything optional back to null / empty

        entry.Title.Should().BeNull();
        entry.Description.Should().BeNull();
        entry.Keywords.Should().BeEmpty();
    }

    [Fact]
    public void UpdateMetadata_does_not_touch_name_owner_or_media()
    {
        var entry = NewEntry();

        Update(entry, title: FileTitle.Create("Khác"));

        entry.Name.Value.Should().Be("Bản tin.wav");
        entry.OwnerId.Should().Be(Owner);
        entry.Media.Should().BeNull();
    }

    [Fact]
    public void UpdateMetadata_rejects_duplicate_keywords_by_normalized_key()
    {
        var entry = NewEntry();
        var duplicates = new[] { Keyword.Create("thời sự"), Keyword.Create("Thời Sự") };

        var act = () => Update(entry, keywords: duplicates);

        act.Should().Throw<DomainException>().WithMessage("*Keyword*");
    }

    [Fact]
    public void UpdateMetadata_is_refused_on_a_trashed_entry()
    {
        var entry = NewEntry();
        entry.MarkDeleted(DateTimeOffset.UtcNow);

        var act = () => Update(entry, title: FileTitle.Create("Mới"));

        act.Should().Throw<DomainException>().WithMessage("*trashed*");
    }

    // --- FileEntry.ChangeStatus ---

    [Fact]
    public void ChangeStatus_is_free_form_between_any_defined_statuses()
    {
        var entry = NewEntry();
        var next = new StatusId(Guid.NewGuid());
        var back = entry.StatusId;

        entry.ChangeStatus(next);
        entry.StatusId.Should().Be(next);

        entry.ChangeStatus(back); // any → any, including "backwards" (clarified free-form)
        entry.StatusId.Should().Be(back);
    }

    [Fact]
    public void ChangeStatus_to_the_same_status_leaves_the_entry_unchanged()
    {
        var entry = NewEntry();

        entry.ChangeStatus(entry.StatusId);

        entry.StatusId.Should().Be(Status);
    }

    [Fact]
    public void ChangeStatus_is_refused_on_a_trashed_entry()
    {
        var entry = NewEntry();
        entry.MarkDeleted(DateTimeOffset.UtcNow);

        var act = () => entry.ChangeStatus(new StatusId(Guid.NewGuid()));

        act.Should().Throw<DomainException>().WithMessage("*trashed*");
    }

    // --- Reconstitute carries the AM fields ---

    [Fact]
    public void Reconstitute_rehydrates_the_AM_fields()
    {
        var language = new LanguageId(Guid.NewGuid());
        var air = AirTime.Create(DateTimeOffset.UtcNow);
        var keywords = new[] { Keyword.Create("thời sự") };

        var entry = FileEntry.Reconstitute(
            new FileId(Guid.NewGuid()), Folder, FileName.Create("n"), null, Owner, Group, Category, Status,
            isDeleted: false, deletedAt: null, media: null,
            description: MetadataText.Create("d", "Description", MetadataText.DescriptionMaxLength),
            author: MetadataText.Create("a", "Author", MetadataText.ShortMaxLength),
            editor: null, source: null, language: language, airAt: air, keywords: keywords);

        entry.Description!.Value.Should().Be("d");
        entry.Author!.Value.Should().Be("a");
        entry.LanguageId.Should().Be(language);
        entry.AirAt.Should().Be(air);
        entry.Keywords.Should().BeEquivalentTo(keywords);
    }
}
