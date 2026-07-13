using AudioMam.Application.Abstractions;
using AudioMam.Domain.Editor.Ports;
using AudioMam.Domain.Editor.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Editor.DeleteEdit;

public sealed record DeleteEditCommand(Guid OwnerId, Guid EditId);

/// <summary>Delete an edit (Sprint 15, feature 023 FR-014). Idempotent and owner-scoped — deleting a
/// missing/foreign edit affects nothing.</summary>
public sealed class DeleteEditHandler(IEditRepository edits, IUnitOfWork uow)
{
    public async Task ExecuteAsync(DeleteEditCommand cmd, CancellationToken ct)
    {
        await edits.DeleteAsync(new UserId(cmd.OwnerId), new EditId(cmd.EditId), ct);
        await uow.SaveChangesAsync(ct);
    }
}
