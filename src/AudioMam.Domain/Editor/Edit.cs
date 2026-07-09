using AudioMam.Domain.Editor.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Domain.Editor;

/// <summary>
/// Aggregate root: a named, user-owned, non-destructive edit — an EDL document (Sprint 15, feature
/// 023). Private per owner (FR-016); the name is unique per owner case-insensitively, so re-saving the
/// same name updates the document in place (upsert — FR-012). Mirrors the search-profile / workspace
/// aggregates. The document is a client-owned opaque envelope; segment rules live in the front-end
/// engine, not here. <see cref="UpdatedAt"/> tracks content and rename changes.
/// </summary>
public sealed class Edit
{
    /// <summary>Per-user edit cap — generous headroom over expected use (mirrors the profile cap).</summary>
    public const int MaxPerUser = 50;

    public EditId Id { get; }
    public UserId OwnerId { get; }
    public EditName Name { get; private set; }
    public EditDocument Document { get; private set; }
    public DateTimeOffset CreatedAt { get; }
    public DateTimeOffset UpdatedAt { get; private set; }

    private Edit(
        EditId id, UserId ownerId, EditName name, EditDocument document,
        DateTimeOffset createdAt, DateTimeOffset updatedAt)
    {
        Id = id;
        OwnerId = ownerId;
        Name = name;
        Document = document;
        CreatedAt = createdAt;
        UpdatedAt = updatedAt;
    }

    /// <summary>Save a configured EDL as a new named edit (FR-012).</summary>
    public static Edit Create(EditName name, UserId owner, EditDocument document, DateTimeOffset now)
        => new(EditId.New(), owner, name, document, createdAt: now, updatedAt: now);

    /// <summary>Rebuild an edit from persisted state (Infrastructure rehydration only).</summary>
    public static Edit Reconstitute(
        EditId id, UserId ownerId, EditName name, EditDocument document,
        DateTimeOffset createdAt, DateTimeOffset updatedAt)
        => new(id, ownerId, name, document, createdAt, updatedAt);

    public void Rename(EditName newName, DateTimeOffset now)
    {
        Name = newName;
        UpdatedAt = now;
    }

    /// <summary>Update-in-place: re-saving an existing name replaces its stored EDL (FR-012 upsert).</summary>
    public void ReplaceDocument(EditDocument document, DateTimeOffset now)
    {
        Document = document;
        UpdatedAt = now;
    }
}
