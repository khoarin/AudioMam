using AudioMam.Application.Abstractions;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;

namespace AudioMam.Application.Catalog.DeleteFolder;

public sealed record DeleteFolderCommand(Guid FolderId);

/// <summary>Soft-deletes a folder and its descendants as one unit (FR-004, recoverable).</summary>
public sealed class DeleteFolderHandler(IFolderRepository folders, IUnitOfWork uow, TimeProvider clock)
{
    public async Task ExecuteAsync(DeleteFolderCommand cmd, CancellationToken ct)
    {
        var id = new FolderId(cmd.FolderId);
        _ = await folders.GetAsync(id, ct) ?? throw new FolderNotFoundException(cmd.FolderId);

        await folders.SoftDeleteSubtreeAsync(id, clock.GetUtcNow(), ct);
        await uow.SaveChangesAsync(ct);
    }
}
