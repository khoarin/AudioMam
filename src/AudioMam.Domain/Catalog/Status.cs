using AudioMam.Domain.Catalog.ValueObjects;

namespace AudioMam.Domain.Catalog;

/// <summary>A file lifecycle value from the fixed, system-defined seeded set (FR-009,
/// clarification 3). Read-only reference data. <paramref name="Code"/> is stable and
/// locale-independent. Since Sprint 11 (feature 018) a status may be <paramref name="IsProtected"/>:
/// files carrying it cannot be trashed (018 FR-006; seeded true for OnAir). Transitions are
/// free-form (018 clarification) — protection is about deletion, not transitions.</summary>
public sealed record Status(StatusId Id, string Code, bool IsInitial, bool IsProtected = false);
