using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Domain.Catalog;

/// <summary>
/// Aggregate root: the catalog record for an audio asset (Sprint 8, FR-001/FR-002). Belongs to
/// exactly one folder (referenced by id, §III) and carries descriptive metadata; since Sprint 9
/// it optionally carries the imported audio's technical properties (<see cref="Media"/> — null
/// means an "empty" entry, e.g. a named file reserved for the S19 recording flow). Media is set
/// only at import-time creation and never mutates. Soft-deletion happens via the containing
/// folder's cascade (FR-005) or the per-file trash (017). Since Sprint 11 (feature 018) the
/// descriptive record is editable after creation (<see cref="UpdateMetadata"/>) and the status
/// mutable (<see cref="ChangeStatus"/>); trashed entries are immutable until restored.
/// </summary>
public sealed class FileEntry
{
    public FileId Id { get; }
    public FolderId FolderId { get; private set; }
    public FileName Name { get; private set; }
    public FileTitle? Title { get; private set; }
    public UserId OwnerId { get; }
    public GroupId GroupId { get; private set; }
    public CategoryId CategoryId { get; private set; }
    public StatusId StatusId { get; private set; }
    public MediaInfo? Media { get; private set; }
    /// <summary>What this file IS (Sprint 22, feature 032): a normal audio asset (default — every
    /// pre-032 file) or a virtual EDL file whose content is the client-owned envelope. Immutable.</summary>
    public FileKind Kind { get; }
    public bool IsDeleted { get; private set; }
    public DateTimeOffset? DeletedAt { get; private set; }

    // --- Sprint 11 (feature 018) AM descriptive fields; all optional (FR-002) ---
    public MetadataText? Description { get; private set; }
    public MetadataText? Author { get; private set; }
    public MetadataText? Editor { get; private set; }
    public MetadataText? Source { get; private set; }
    public LanguageId? LanguageId { get; private set; }
    public AirTime? AirAt { get; private set; }
    public IReadOnlyCollection<Keyword> Keywords { get; private set; }

    private FileEntry(
        FileId id, FolderId folderId, FileName name, FileTitle? title, UserId ownerId,
        GroupId groupId, CategoryId categoryId, StatusId statusId,
        bool isDeleted, DateTimeOffset? deletedAt, MediaInfo? media,
        MetadataText? description = null, MetadataText? author = null, MetadataText? editor = null,
        MetadataText? source = null, LanguageId? language = null, AirTime? airAt = null,
        IReadOnlyCollection<Keyword>? keywords = null, FileKind kind = FileKind.Audio)
    {
        if (kind == FileKind.Edl && media is not null)
            throw new DomainException("A virtual EDL file never carries media.");
        Id = id;
        FolderId = folderId;
        Name = name;
        Title = title;
        OwnerId = ownerId;
        GroupId = groupId;
        CategoryId = categoryId;
        StatusId = statusId;
        Kind = kind;
        IsDeleted = isDeleted;
        DeletedAt = deletedAt;
        Media = media;
        Description = description;
        Author = author;
        Editor = editor;
        Source = source;
        LanguageId = language;
        AirAt = airAt;
        Keywords = RequireUniqueKeywords(keywords ?? []);
    }

    /// <summary>Create a live file entry without media (explicit creation / named empty file,
    /// FR-017). The caller (use case) resolves defaults for group / category / status and
    /// validates the references exist (FR-002/FR-010); name uniqueness within the folder is
    /// re-checked at the repository/DB boundary (FR-003).</summary>
    public static FileEntry Create(
        FolderId folderId, FileName name, UserId owner, FileTitle? title,
        GroupId group, CategoryId category, StatusId status)
        => new(FileId.New(), folderId, name, title, owner, group, category, status,
            isDeleted: false, deletedAt: null, media: null);

    /// <summary>Create a live file entry with its imported media set at birth (Sprint 9 FR-009);
    /// same defaulting/validation contract as <see cref="Create"/>.</summary>
    public static FileEntry CreateImported(
        FolderId folderId, FileName name, UserId owner, FileTitle? title,
        GroupId group, CategoryId category, StatusId status, MediaInfo media)
        => new(FileId.New(), folderId, name, title, owner, group, category, status,
            isDeleted: false, deletedAt: null, media: media);

    /// <summary>Create a live VIRTUAL EDL file (Sprint 22, feature 032, US4): kind = Edl, no media —
    /// its content is the client-owned envelope, stored via the EDL side tables. Same defaulting /
    /// validation contract as <see cref="Create"/>.</summary>
    public static FileEntry CreateVirtualEdl(
        FolderId folderId, FileName name, UserId owner, FileTitle? title,
        GroupId group, CategoryId category, StatusId status)
        => new(FileId.New(), folderId, name, title, owner, group, category, status,
            isDeleted: false, deletedAt: null, media: null, kind: FileKind.Edl);

    /// <summary>Rebuild from persisted state (Infrastructure rehydration only).</summary>
    public static FileEntry Reconstitute(
        FileId id, FolderId folderId, FileName name, FileTitle? title, UserId ownerId,
        GroupId groupId, CategoryId categoryId, StatusId statusId,
        bool isDeleted, DateTimeOffset? deletedAt, MediaInfo? media = null,
        MetadataText? description = null, MetadataText? author = null, MetadataText? editor = null,
        MetadataText? source = null, LanguageId? language = null, AirTime? airAt = null,
        IReadOnlyCollection<Keyword>? keywords = null, FileKind kind = FileKind.Audio)
        => new(id, folderId, name, title, ownerId, groupId, categoryId, statusId, isDeleted,
            deletedAt, media, description, author, editor, source, language, airAt, keywords, kind);

    /// <summary>Soft-delete (recoverable) — invoked by the folder-delete cascade (FR-005) and,
    /// since Sprint 10, by the per-file trash operation (feature 017 FR-009).</summary>
    public void MarkDeleted(DateTimeOffset now)
    {
        IsDeleted = true;
        DeletedAt = now;
    }

    // --- Sprint 10 (feature 017) lifecycle operations ---

    /// <summary>Rename the entry's unique name — the title is untouched (017 FR-001, clarified).
    /// Uniqueness among live shown-names is the calling use case's responsibility (research D2).</summary>
    public void Rename(FileName newName) => Name = newName;

    /// <summary>Re-parent the entry into another folder; identity, metadata, and media are
    /// preserved (017 FR-003). Destination checks live in the use case. The status never changes
    /// on move (018 FR-013 — automatic migration is deferred to Sprint 12).</summary>
    public void MoveTo(FolderId target) => FolderId = target;

    /// <summary>Undo a soft-delete (017 FR-011). Folder-liveness and name-reservation checks are
    /// the calling use case's responsibility.</summary>
    public void Restore()
    {
        IsDeleted = false;
        DeletedAt = null;
    }

    /// <summary>Spawn an independent copy of <paramref name="source"/> in
    /// <paramref name="targetFolder"/> (017 FR-005): the descriptive metadata (title, group,
    /// category, and since 018 the AM fields) is carried, the status resets to the designated
    /// initial status (a copy has not been through any workflow), and the copying user becomes
    /// the owner. Media rides along only in full mode — and only when the source has any (an
    /// empty source copies to another empty entry).</summary>
    public static FileEntry CopyFrom(
        FileEntry source, FolderId targetFolder, FileName freeName, UserId copier,
        StatusId initialStatus, bool includeMedia)
        => new(FileId.New(), targetFolder, freeName, source.Title, copier,
            source.GroupId, source.CategoryId, initialStatus,
            isDeleted: false, deletedAt: null, media: includeMedia ? source.Media : null,
            description: source.Description, author: source.Author, editor: source.Editor,
            source: source.Source, language: source.LanguageId, airAt: source.AirAt,
            keywords: source.Keywords, kind: source.Kind); // an EDL copy stays an EDL (032, data-model §4.1)

    // --- Sprint 11 (feature 018) metadata & status operations ---

    /// <summary>Apply the full editable AM field set (018 FR-002) — the whole-form save; the
    /// use case computes the history diff before calling. Name, owner, and media are never
    /// touched here (name is 017 Rename's job). Reference existence (group / category /
    /// language) is validated by the use case against reader ports (014 contract).</summary>
    public void UpdateMetadata(
        FileTitle? title, GroupId group, CategoryId category,
        MetadataText? description, MetadataText? author, MetadataText? editor, MetadataText? source,
        LanguageId? language, AirTime? airAt, IReadOnlyCollection<Keyword> keywords)
    {
        RequireLive();

        Title = title;
        GroupId = group;
        CategoryId = category;
        Description = description;
        Author = author;
        Editor = editor;
        Source = source;
        LanguageId = language;
        AirAt = airAt;
        Keywords = RequireUniqueKeywords(keywords);
    }

    /// <summary>Set the lifecycle status — free-form, any defined status from any status
    /// (018 FR-005, clarified). Setting the current status is a harmless no-op; the use case
    /// skips the history entry in that case (FR-007).</summary>
    public void ChangeStatus(StatusId next)
    {
        RequireLive();
        StatusId = next;
    }

    // --- Sprint 19 (feature 027) recording ---

    /// <summary>Attach recorded media to a previously-empty entry (Sprint 19 recording): the reserved
    /// named empty file (FR-011) becomes media-bearing. Guarded — media is set <b>exactly once</b> and
    /// never overwritten: an entry that already has media, or a trashed entry, is rejected. Only
    /// <see cref="Media"/> changes; id, name, and metadata are preserved so references to the reserved
    /// entry stay valid. The recorded bytes are validated + stored by the calling use case, as import does.</summary>
    public void AttachRecordedMedia(MediaInfo media)
    {
        RequireLive();
        if (Kind == FileKind.Edl)
            throw new DomainException("A virtual EDL file never carries media."); // 032 US4
        if (Media is not null)
            throw new DomainException("File already has media; recording never overwrites existing media.");
        Media = media;
    }

    private void RequireLive()
    {
        if (IsDeleted)
            throw new DomainException("File is trashed and cannot be edited until restored.");
    }

    private static IReadOnlyCollection<Keyword> RequireUniqueKeywords(IReadOnlyCollection<Keyword> keywords)
    {
        var keys = new HashSet<string>(StringComparer.Ordinal);
        foreach (var keyword in keywords)
        {
            if (!keys.Add(keyword.ComparisonKey))
                throw new DomainException($"Keyword '{keyword.Value}' appears more than once.");
        }

        return keywords.ToArray();
    }
}
