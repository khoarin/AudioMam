using AudioMam.Application.Editor.Mapping;
using AudioMam.Domain.Editor.Ports;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Editor.ListEdits;

public sealed record ListEditsQuery(Guid OwnerId);

/// <summary>The caller's saved edits, most-recently-updated first (Sprint 15, feature 023 FR-014).
/// Summaries only — the full EDL document loads on reopen (GetEdit) to keep the list light.</summary>
public sealed class ListEditsHandler(IEditRepository edits)
{
    public async Task<IReadOnlyList<EditSummaryDto>> ExecuteAsync(ListEditsQuery query, CancellationToken ct)
    {
        var list = await edits.ListAsync(new UserId(query.OwnerId), ct);
        return list.Select(e => e.ToSummaryDto()).ToList();
    }
}
