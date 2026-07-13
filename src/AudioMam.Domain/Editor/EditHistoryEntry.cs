using System.Text.Json;
using AudioMam.Domain.Editor.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Domain.Editor;

/// <summary>The kind of one recorded event on a saved edit (feature 029). Extensible; today only a
/// watch-folder export is audited.</summary>
public enum EditHistoryKind
{
    /// <summary>A watch-folder export of the edit (feature 029 US2). Detail carries the unique base
    /// name written, the delivered format, and the destination.</summary>
    Exported,
}

/// <summary>
/// Append-only record of one event on a saved edit (feature 029 US2). Mirrors the catalog's
/// <c>FileHistoryEntry</c>: immutable, never user-edited or deleted, and written in the same
/// transaction as the event it describes. The subject is the EDIT (not its source files), because a
/// mixdown export is an operation on the edit as a whole (data-model §2). <see cref="Detail"/> is the
/// canonical camelCase JSON — built here so every producer writes the identical shape.
/// </summary>
public sealed class EditHistoryEntry
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public Guid Id { get; }
    public EditId EditId { get; }
    public EditHistoryKind Kind { get; }
    public UserId ActorId { get; }
    public DateTimeOffset OccurredAt { get; }
    public string Detail { get; }

    private EditHistoryEntry(
        Guid id, EditId editId, EditHistoryKind kind, UserId actorId, DateTimeOffset occurredAt, string detail)
    {
        Id = id;
        EditId = editId;
        Kind = kind;
        ActorId = actorId;
        OccurredAt = occurredAt;
        Detail = detail;
    }

    /// <summary>A successful watch-folder export (FR-008). Records the unique base name written, the
    /// delivered format (mp3 | bwf), and the destination.</summary>
    public static EditHistoryEntry Exported(
        EditId edit, UserId actor, DateTimeOffset now, string exportedAs, string format)
        => new(Guid.NewGuid(), edit, EditHistoryKind.Exported, actor, now,
            JsonSerializer.Serialize(new { exportedAs, format, destination = "watch-folder" }, Json));

    /// <summary>Rebuild from persisted state (Infrastructure rehydration only).</summary>
    public static EditHistoryEntry Reconstitute(
        Guid id, EditId editId, EditHistoryKind kind, UserId actorId, DateTimeOffset occurredAt, string detail)
        => new(id, editId, kind, actorId, occurredAt, detail);

    /// <summary>Stable wire/storage name for a kind (camelCase; editor.edit_history.kind).</summary>
    public static string ToWire(EditHistoryKind kind) => kind switch
    {
        EditHistoryKind.Exported => "exported",
        _ => throw new ArgumentOutOfRangeException(nameof(kind), kind, null),
    };

    public static EditHistoryKind FromWire(string wire) => wire switch
    {
        "exported" => EditHistoryKind.Exported,
        _ => throw new DomainException($"Unknown edit history kind '{wire}'."),
    };
}
