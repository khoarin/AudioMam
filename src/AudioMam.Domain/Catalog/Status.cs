using AudioMam.Domain.Catalog.ValueObjects;

namespace AudioMam.Domain.Catalog;

/// <summary>A file lifecycle value from the fixed, system-defined seeded set (FR-009,
/// clarification 3). Read-only reference data this sprint — the state machine and any evolution
/// of the set belong to Sprint 11. <paramref name="Code"/> is stable and locale-independent.</summary>
public sealed record Status(StatusId Id, string Code, bool IsInitial);
