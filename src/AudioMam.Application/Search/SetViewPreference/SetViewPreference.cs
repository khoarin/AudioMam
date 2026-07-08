using AudioMam.Application.Abstractions;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Search;
using AudioMam.Domain.Search.Ports;

namespace AudioMam.Application.Search.SetViewPreference;

public sealed record SetViewPreferenceCommand(
    Guid OwnerId, IReadOnlyList<string> Columns, string SortField, string SortDirection);

/// <summary>Persist the user's standing column selection and sort (Sprint 14, feature 022 FR-012).
/// Validates the view against the known column/sort sets; applying a profile never routes here — a
/// profile's layout is transient over this preference (FR-014).</summary>
public sealed class SetViewPreferenceHandler(IResultViewPreferenceRepository preferences, IUnitOfWork uow)
{
    public async Task<ResultViewPreferenceDto> ExecuteAsync(SetViewPreferenceCommand cmd, CancellationToken ct)
    {
        SearchViewValidation.Validate(cmd.Columns, cmd.SortField, cmd.SortDirection);

        var preference = new ResultViewPreference(cmd.Columns, cmd.SortField, cmd.SortDirection);
        await preferences.SetAsync(new UserId(cmd.OwnerId), preference, ct);
        await uow.SaveChangesAsync(ct);

        return new ResultViewPreferenceDto(
            preference.Columns, new ResultSortDto(preference.SortField, preference.SortDirection));
    }
}
