using System.Text.Json;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Domain.Catalog;

/// <summary>The kind of one recorded change (feature 018 FR-007..FR-009, data-model §5).</summary>
public enum FileHistoryKind
{
    Created,
    MetadataEdited,
    StatusChanged,
    Renamed,
    Moved,
    Trashed,
    Restored,

    /// <summary>A watch-folder export (feature 019 US2). Detail carries the unique base name
    /// written and the canonical media format.</summary>
    Exported,

    /// <summary>A virtual EDL file's content was re-saved IN PLACE (feature 032 US4, Q8).</summary>
    EdlUpdated,
}

/// <summary>One changed AM field inside a <see cref="FileHistoryKind.MetadataEdited"/> entry —
/// the field's wire name with its previous and new value (clarified: full audit detail).
/// Values are strings or string arrays (keywords), null for empty.</summary>
public sealed record FieldChange(string Field, object? Previous, object? New);

/// <summary>
/// Append-only record of one change to one file (feature 018 US3): its kind, the acting user,
/// the moment, and kind-specific detail. Entries are immutable and never user-edited or deleted
/// (FR-009); they are written in the same transaction as the change they describe (research §2).
/// <para><see cref="Detail"/> is the canonical JSON document (camelCase keys, data-model §5) —
/// built here so every producer writes the identical shape; like <c>MediaFormat</c>'s wire form,
/// the serialized representation is part of the domain contract.</para>
/// </summary>
public sealed class FileHistoryEntry
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public Guid Id { get; }
    public FileId FileId { get; }
    public FileHistoryKind Kind { get; }
    public UserId ActorId { get; }
    public DateTimeOffset OccurredAt { get; }
    public string Detail { get; }

    private FileHistoryEntry(
        Guid id, FileId fileId, FileHistoryKind kind, UserId actorId,
        DateTimeOffset occurredAt, string detail)
    {
        Id = id;
        FileId = fileId;
        Kind = kind;
        ActorId = actorId;
        OccurredAt = occurredAt;
        Detail = detail;
    }

    private static FileHistoryEntry New(FileId file, FileHistoryKind kind, UserId actor,
        DateTimeOffset now, object detail)
        => new(Guid.NewGuid(), file, kind, actor, now, JsonSerializer.Serialize(detail, Json));

    /// <summary>Birth of the entry — explicit creation, import, or copy. A copy's history starts
    /// here and inherits nothing (FR-012); it records its source for traceability.</summary>
    public static FileHistoryEntry Created(FileId file, UserId actor, DateTimeOffset now, FileId? copiedFrom = null)
        => New(file, FileHistoryKind.Created, actor, now,
            copiedFrom is { } source ? new { copiedFromFileId = source.Value } : new object());

    /// <summary>One AM form save — only the fields that actually changed, each with its previous
    /// and new value (FR-008).</summary>
    public static FileHistoryEntry MetadataEdited(FileId file, UserId actor, DateTimeOffset now,
        IReadOnlyList<FieldChange> changes)
        => New(file, FileHistoryKind.MetadataEdited, actor, now,
            new { changes = changes.Select(c => new { field = c.Field, previous = c.Previous, @new = c.New }) });

    /// <summary>A status transition (FR-007). Manual this sprint; the S12 migration writes the
    /// same kind.</summary>
    public static FileHistoryEntry StatusChanged(FileId file, UserId actor, DateTimeOffset now,
        StatusId previous, StatusId next)
        => New(file, FileHistoryKind.StatusChanged, actor, now,
            new { previousStatusId = previous.Value, newStatusId = next.Value });

    public static FileHistoryEntry Renamed(FileId file, UserId actor, DateTimeOffset now,
        string previous, string next)
        => New(file, FileHistoryKind.Renamed, actor, now, new { previous, @new = next });

    /// <summary>A move between folders (FR-013). Folder names are snapshots at move time —
    /// a later folder rename or purge never rewrites or breaks the displayed entry.</summary>
    public static FileHistoryEntry Moved(FileId file, UserId actor, DateTimeOffset now,
        FolderId from, string fromName, FolderId to, string toName)
        => New(file, FileHistoryKind.Moved, actor, now, new
        {
            fromFolderId = from.Value,
            toFolderId = to.Value,
            fromFolderName = fromName,
            toFolderName = toName,
        });

    public static FileHistoryEntry Trashed(FileId file, UserId actor, DateTimeOffset now)
        => New(file, FileHistoryKind.Trashed, actor, now, new object());

    public static FileHistoryEntry Restored(FileId file, UserId actor, DateTimeOffset now)
        => New(file, FileHistoryKind.Restored, actor, now, new object());

    /// <summary>A successful watch-folder export (feature 019 US2, FR-007). Records the unique
    /// base name written to the drop-folder and the canonical media format; the file's status is
    /// untouched.</summary>
    public static FileHistoryEntry Exported(FileId file, UserId actor, DateTimeOffset now,
        string exportedAs, string format)
        => New(file, FileHistoryKind.Exported, actor, now, new { exportedAs, format });

    /// <summary>A virtual EDL file's in-place re-save (feature 032 US4 — Save updates the same
    /// file; Save-as-new creates another, recorded as <see cref="FileHistoryKind.Created"/>).</summary>
    public static FileHistoryEntry EdlUpdated(FileId file, UserId actor, DateTimeOffset now)
        => New(file, FileHistoryKind.EdlUpdated, actor, now, new object());

    /// <summary>Rebuild from persisted state (Infrastructure rehydration only).</summary>
    public static FileHistoryEntry Reconstitute(
        Guid id, FileId fileId, FileHistoryKind kind, UserId actorId,
        DateTimeOffset occurredAt, string detail)
        => new(id, fileId, kind, actorId, occurredAt, detail);

    /// <summary>Stable wire/storage name for a kind (camelCase, contract + file_history.kind).</summary>
    public static string ToWire(FileHistoryKind kind) => kind switch
    {
        FileHistoryKind.Created => "created",
        FileHistoryKind.MetadataEdited => "metadataEdited",
        FileHistoryKind.StatusChanged => "statusChanged",
        FileHistoryKind.Renamed => "renamed",
        FileHistoryKind.Moved => "moved",
        FileHistoryKind.Trashed => "trashed",
        FileHistoryKind.Restored => "restored",
        FileHistoryKind.Exported => "exported",
        FileHistoryKind.EdlUpdated => "edlUpdated",
        _ => throw new ArgumentOutOfRangeException(nameof(kind), kind, null),
    };

    public static FileHistoryKind FromWire(string wire) => wire switch
    {
        "created" => FileHistoryKind.Created,
        "metadataEdited" => FileHistoryKind.MetadataEdited,
        "statusChanged" => FileHistoryKind.StatusChanged,
        "renamed" => FileHistoryKind.Renamed,
        "moved" => FileHistoryKind.Moved,
        "trashed" => FileHistoryKind.Trashed,
        "restored" => FileHistoryKind.Restored,
        "exported" => FileHistoryKind.Exported,
        "edlUpdated" => FileHistoryKind.EdlUpdated,
        _ => throw new DomainException($"Unknown history kind '{wire}'."),
    };
}
