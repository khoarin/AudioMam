using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>
/// The deterministic ids seeded by <c>V4__catalog_reference_permissions.sql</c>. Single source of
/// truth on the .NET side — the API identity and tests reference these instead of re-typing
/// literals. Keep in lockstep with the migration header.
/// </summary>
public static class SeedIds
{
    /// <summary>The Sprint-0 'admin' account (deterministic: SHA-256("audiomam:user:admin")[0..16]).</summary>
    public static readonly UserId AdminUser = new(Guid.Parse("538b68c4-3dfb-33a0-bb32-b159b162f17e"));

    public static readonly GroupId DefaultGroup = new(Guid.Parse("11111111-1111-1111-1111-111111111111"));

    public static readonly CategoryId UncategorizedCategory = new(Guid.Parse("22222222-2222-2222-2222-222222222222"));

    public static readonly StatusId StatusNew = new(Guid.Parse("33333333-3333-3333-3333-333333333301"));
    public static readonly StatusId StatusReady = new(Guid.Parse("33333333-3333-3333-3333-333333333302"));
    public static readonly StatusId StatusOnAir = new(Guid.Parse("33333333-3333-3333-3333-333333333303"));
    public static readonly StatusId StatusArchived = new(Guid.Parse("33333333-3333-3333-3333-333333333304"));

    // V7__file_metadata_history.sql (feature 018)
    public static readonly LanguageId LanguageVietnamese = new(Guid.Parse("44444444-4444-4444-4444-444444444401"));
    public static readonly LanguageId LanguageEnglish = new(Guid.Parse("44444444-4444-4444-4444-444444444402"));
}
