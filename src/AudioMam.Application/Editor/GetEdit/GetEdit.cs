using AudioMam.Application.Editor.Mapping;
using AudioMam.Domain.Editor.Ports;
using AudioMam.Domain.Editor.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Editor.GetEdit;

public sealed record GetEditQuery(Guid OwnerId, Guid EditId);

/// <summary>Get one edit's full EDL document to reopen (Sprint 15, feature 023 FR-013).</summary>
public sealed class GetEditHandler(IEditRepository edits)
{
    public async Task<EditDto> ExecuteAsync(GetEditQuery query, CancellationToken ct)
    {
        var edit = await edits.GetAsync(new UserId(query.OwnerId), new EditId(query.EditId), ct)
            ?? throw new EditNotFoundException(query.EditId);
        return edit.ToDto();
    }
}
