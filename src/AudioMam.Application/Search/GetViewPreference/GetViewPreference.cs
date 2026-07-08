using AudioMam.Domain.Identity;
using AudioMam.Domain.Search;
using AudioMam.Domain.Search.Ports;

namespace AudioMam.Application.Search.GetViewPreference;

public sealed record GetViewPreferenceQuery(Guid OwnerId);

/// <summary>The user's standing result-view preference (Sprint 14, feature 022 FR-012); the Sprint 13
/// fixed default when the user has never customised anything.</summary>
public sealed class GetViewPreferenceHandler(IResultViewPreferenceRepository preferences)
{
    public async Task<ResultViewPreferenceDto> ExecuteAsync(GetViewPreferenceQuery query, CancellationToken ct)
    {
        var preference = await preferences.GetAsync(new UserId(query.OwnerId), ct)
            ?? ResultViewPreference.Default;

        return new ResultViewPreferenceDto(
            preference.Columns, new ResultSortDto(preference.SortField, preference.SortDirection));
    }
}
