namespace AudioMam.Application.Catalog;

/// <summary>Flat response DTOs for the Catalog API (hand-mapped per back-end §VI — no AutoMapper).</summary>
public sealed record FolderDto(Guid Id, string Name, Guid? ParentId, Guid OwnerId, bool IsPersonal);

/// <summary>Technical properties of an entry's imported audio (Sprint 9 FR-004); null on the
/// parent DTO means an empty entry (no media yet).</summary>
public sealed record MediaDto(
    string Format,
    long DurationMs,
    int SampleRateHz,
    short Channels,
    short? BitDepth,
    int? BitRateKbps,
    long SizeBytes,
    string SourceFileName);

public sealed record FileDto(
    Guid Id,
    Guid FolderId,
    string Name,
    string? Title,
    Guid OwnerId,
    Guid GroupId,
    Guid CategoryId,
    Guid StatusId,
    MediaDto? Media,
    // Sprint 10 (feature 017): non-null in a folder listing marks this row as a LINK appearance —
    // the field values are the ROOT file's and FolderId is the root's home folder. Null on the
    // root's own row and on single-entry responses (rename/move/copy/restore/get).
    Guid? LinkId = null,
    // Sprint 11 (feature 018): the AM descriptive fields (FR-001/FR-002); all optional.
    string? Description = null,
    string? Author = null,
    string? Editor = null,
    string? Source = null,
    Guid? LanguageId = null,
    DateTimeOffset? AirAt = null,
    // Always an array on the wire (empty when the file has no tags); nullable here only so the
    // dozens of pre-018 construction sites keep compiling with their positional arguments.
    IReadOnlyList<string>? Keywords = null,
    // Sprint 22 (feature 032): what the file IS — "audio" (default) or a virtual "edl" file.
    string Kind = "audio");

/// <summary>A language from the fixed seeded pick-list (feature 018 US1).</summary>
public sealed record LanguageDto(Guid Id, string Code, string Name);

/// <summary>Result of a watch-folder export (feature 019 US2): the unique base name written to
/// the drop-folder (media + XML share it) and the canonical media format produced.</summary>
public sealed record ExportResultDto(string ExportedAs, string Format);

/// <summary>One immutable history entry of a file (feature 018 US3), newest first in listings.
/// <paramref name="Detail"/> is the kind-specific JSON document (data-model §5), passed through
/// verbatim to the client.</summary>
public sealed record FileHistoryEntryDto(
    Guid Id,
    string Kind,
    Guid ActorId,
    string ActorName,
    DateTimeOffset OccurredAt,
    System.Text.Json.JsonElement Detail);

/// <summary>A link appearance created by POST /files/{id}/links (Sprint 10 US5).</summary>
public sealed record FileLinkDto(Guid Id, Guid FileId, Guid FolderId);

public sealed record FolderContentsDto(
    IReadOnlyList<FolderDto> Folders,
    IReadOnlyList<FileDto> Files);

/// <summary>One trashed file as shown under the Trash node (Sprint 10 US3, feature 017 FR-011):
/// its label, original folder, deletion time, and whether it carries audio.</summary>
public sealed record TrashEntryDto(
    Guid FileId,
    string Name,
    string? Title,
    Guid OriginalFolderId,
    string OriginalFolderName,
    DateTimeOffset DeletedAt,
    bool HasMedia);

/// <summary>One search result row (feature 021, extended for 022, FR-005/FR-010). Browse-level fields
/// are always present; read-level detail (<see cref="Title"/> and the Sprint 14 columns) is null when
/// the actor may browse but not read the containing folder (detail withheld, FR-009). The client shows
/// or hides columns locally from this full permitted set (research §6).</summary>
public sealed record SearchResultDto(
    Guid FileId,
    Guid FolderId,
    string Name,
    string? Title,
    string FolderPath,
    string? StatusCode = null,
    DateTimeOffset? ImportedAt = null,
    DateTimeOffset? AirAt = null,
    long? DurationMs = null,
    string? Format = null,
    string? Author = null,
    string? Editor = null,
    string? Source = null,
    IReadOnlyList<string>? Keywords = null,
    // Sprint 22 (feature 032): "audio" (default) or a virtual "edl" file.
    string Kind = "audio");

/// <summary>The quick-search response (feature 021): the top results (FR-012) and whether more
/// matched than were returned ("refine your search").</summary>
public sealed record SearchResponseDto(
    IReadOnlyList<SearchResultDto> Results,
    bool HasMore);
