using AudioMam.Domain.Identity;
using AudioMam.Domain.Search.ValueObjects;

namespace AudioMam.Domain.Search;

/// <summary>
/// Aggregate root: a named, user-owned saved search (Sprint 14, feature 022) — a query definition +
/// filters + view configuration, never a frozen result set (FR-013). Private per owner (FR-015); the
/// name is unique per owner (case-insensitively), so re-saving the same name updates the definition in
/// place (upsert). Mirrors the workspace aggregate. <see cref="UpdatedAt"/> tracks content changes.
/// </summary>
public sealed class SearchProfile
{
    /// <summary>Per-user profile cap (FR-015) — generous headroom over expected use.</summary>
    public const int MaxPerUser = 50;

    public SearchProfileId Id { get; }
    public UserId OwnerId { get; }
    public ProfileName Name { get; private set; }
    public SearchDefinition Definition { get; private set; }
    public DateTimeOffset CreatedAt { get; }
    public DateTimeOffset UpdatedAt { get; private set; }

    private SearchProfile(
        SearchProfileId id, UserId ownerId, ProfileName name, SearchDefinition definition,
        DateTimeOffset createdAt, DateTimeOffset updatedAt)
    {
        Id = id;
        OwnerId = ownerId;
        Name = name;
        Definition = definition;
        CreatedAt = createdAt;
        UpdatedAt = updatedAt;
    }

    /// <summary>Save a fully configured search as a new named profile (FR-013).</summary>
    public static SearchProfile Create(ProfileName name, UserId owner, SearchDefinition definition, DateTimeOffset now)
        => new(SearchProfileId.New(), owner, name, definition, createdAt: now, updatedAt: now);

    /// <summary>Rebuild a profile from persisted state (Infrastructure rehydration only).</summary>
    public static SearchProfile Reconstitute(
        SearchProfileId id, UserId ownerId, ProfileName name, SearchDefinition definition,
        DateTimeOffset createdAt, DateTimeOffset updatedAt)
        => new(id, ownerId, name, definition, createdAt, updatedAt);

    public void Rename(ProfileName newName, DateTimeOffset now)
    {
        Name = newName;
        UpdatedAt = now;
    }

    /// <summary>Update-in-place: re-saving an existing name replaces its stored definition (FR-013 upsert).</summary>
    public void ReplaceDefinition(SearchDefinition definition, DateTimeOffset now)
    {
        Definition = definition;
        UpdatedAt = now;
    }
}
