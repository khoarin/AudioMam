using AudioMam.Domain.Identity;
using AudioMam.Domain.Search.ValueObjects;

namespace AudioMam.Domain.Search;

/// <summary>
/// A record that the user ran a search at a point in time (Sprint 14, feature 022 FR-016/FR-017). Not
/// a rich aggregate — a per-user append log entry. <see cref="QueryKey"/> is a stable hash of the
/// definition used to coalesce an identical CONSECUTIVE search; <see cref="ExecutedAt"/> drives the
/// rolling Today / Last 7 days / Last 30 days buckets and the 30-day prune. Private per owner.
/// </summary>
public sealed record SearchHistoryEntry(
    Guid Id,
    UserId OwnerId,
    SearchDefinition Definition,
    string QueryKey,
    DateTimeOffset ExecutedAt);
