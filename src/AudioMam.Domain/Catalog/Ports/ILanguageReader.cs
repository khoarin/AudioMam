using AudioMam.Domain.Catalog.ValueObjects;

namespace AudioMam.Domain.Catalog.Ports;

/// <summary>Read port over the fixed, system-seeded language set the AM form picks from
/// (feature 018, clarified: pick-list, not user-manageable — the statuses regime).</summary>
public interface ILanguageReader
{
    Task<IReadOnlyList<Language>> ListAsync(CancellationToken ct);

    Task<bool> ExistsAsync(LanguageId id, CancellationToken ct);
}
