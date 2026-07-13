using AudioMam.Application.Abstractions;
using AudioMam.Application.Editor.Mapping;
using AudioMam.Domain.Editor.Ports;
using AudioMam.Domain.Editor.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Editor.RenameEdit;

public sealed record RenameEditCommand(Guid OwnerId, Guid EditId, string Name);

/// <summary>Rename an edit (Sprint 15, feature 023 FR-014); the document is unchanged. Renaming onto a
/// name another of the owner's edits already uses is a conflict (unlike save, which upserts).</summary>
public sealed class RenameEditHandler(IEditRepository edits, IUnitOfWork uow, TimeProvider clock)
{
    public async Task<EditDto> ExecuteAsync(RenameEditCommand cmd, CancellationToken ct)
    {
        var owner = new UserId(cmd.OwnerId);
        var id = new EditId(cmd.EditId);
        var name = EditName.Create(cmd.Name);

        var edit = await edits.GetAsync(owner, id, ct)
            ?? throw new EditNotFoundException(cmd.EditId);

        if (await edits.ExistsWithNameAsync(owner, name.ComparisonKey, excludeId: id, ct))
            throw new DuplicateEditNameException(name.Value);

        edit.Rename(name, clock.GetUtcNow());
        await edits.UpdateAsync(edit, ct);
        await uow.SaveChangesAsync(ct);
        return edit.ToDto();
    }
}
