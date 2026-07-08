using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog.Mapping;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.CreateFileEntry;

public sealed record CreateFileEntryCommand(
    Guid FolderId, Guid OwnerId, string Name, string? Title,
    Guid? GroupId, Guid? CategoryId, Guid? StatusId);

/// <summary>
/// Creates a file entry in a folder (FR-001): name required; omitted group/category/status take
/// the seeded defaults — owner's primary group, Uncategorized, initial status (FR-002); supplied
/// references must resolve (FR-010); folder-scoped name uniqueness enforced (FR-003).
/// </summary>
public sealed class CreateFileEntryHandler(
    IFolderRepository folders,
    IFileEntryRepository files,
    IReferenceDataReader references,
    IFolderAccessEvaluator access,
    IFileHistoryRepository history,
    IUnitOfWork uow,
    TimeProvider clock)
{
    public async Task<FileDto> ExecuteAsync(CreateFileEntryCommand cmd, CancellationToken ct)
    {
        var name = FileName.Create(cmd.Name);
        var title = FileTitle.Create(cmd.Title);
        var owner = new UserId(cmd.OwnerId);

        var folder = await folders.GetAsync(new FolderId(cmd.FolderId), ct)
                     ?? throw new FolderNotFoundException(cmd.FolderId);

        var rights = await access.GetEffectiveRightsAsync(owner, folder, ct);
        if (!rights.Contains(AccessRight.Browse))
            throw new FolderNotFoundException(cmd.FolderId);
        if (!rights.Contains(AccessRight.Write))
            throw new AccessDeniedException(cmd.FolderId);

        // Reserve against the whole shown-name domain: live files AND link shown-names (017 D2).
        if (await files.ExistsShownNameAsync(folder.Id, name.ComparisonKey, ct))
            throw new DuplicateFileNameException(name.Value);

        var group = await ResolveGroupAsync(cmd.GroupId, owner, ct);
        var category = await ResolveCategoryAsync(cmd.CategoryId, ct);
        var status = await ResolveStatusAsync(cmd.StatusId, ct);

        var file = FileEntry.Create(folder.Id, name, owner, title, group, category, status);

        await files.AddAsync(file, ct);
        await history.AppendAsync(FileHistoryEntry.Created(file.Id, owner, clock.GetUtcNow()), ct);
        await uow.SaveChangesAsync(ct);

        return file.ToDto();
    }

    private async Task<GroupId> ResolveGroupAsync(Guid? requested, UserId owner, CancellationToken ct)
    {
        if (requested is { } id)
        {
            var group = new GroupId(id);
            if (!await references.GroupExistsAsync(group, ct))
                throw new UnknownReferenceException("group", id);
            return group;
        }

        return await references.GetPrimaryGroupAsync(owner, ct)
               ?? throw new UnknownReferenceException("group", owner.Value);
    }

    private async Task<CategoryId> ResolveCategoryAsync(Guid? requested, CancellationToken ct)
    {
        if (requested is { } id)
        {
            var category = new CategoryId(id);
            if (!await references.CategoryExistsAsync(category, ct))
                throw new UnknownReferenceException("category", id);
            return category;
        }

        return await references.GetDefaultCategoryAsync(ct);
    }

    private async Task<StatusId> ResolveStatusAsync(Guid? requested, CancellationToken ct)
    {
        if (requested is { } id)
        {
            var status = new StatusId(id);
            if (!await references.StatusExistsAsync(status, ct))
                throw new UnknownReferenceException("status", id);
            return status;
        }

        return await references.GetInitialStatusAsync(ct);
    }
}
