using AudioMam.Domain.Catalog.ValueObjects;

namespace AudioMam.Domain.Catalog;

/// <summary>A language from the fixed, system-seeded pick-list the AM form's language field
/// references (feature 018, clarified: fixed choice list — listable, not user-manageable this
/// sprint, the same regime as <see cref="Status"/>). Seeded: Vietnamese, English.</summary>
public sealed record Language(LanguageId Id, string Code, string Name);
