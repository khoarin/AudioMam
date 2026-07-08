using AudioMam.Application.Catalog.Mapping;
using AudioMam.Domain.Catalog.Ports;

namespace AudioMam.Application.Catalog.GetLanguages;

/// <summary>The fixed language pick-list for the AM form (feature 018 US1) — the seeded set,
/// listable, not user-manageable (clarification).</summary>
public sealed class GetLanguagesHandler(ILanguageReader languages)
{
    public async Task<IReadOnlyList<LanguageDto>> ExecuteAsync(CancellationToken ct)
        => (await languages.ListAsync(ct)).Select(l => l.ToDto()).ToList();
}
