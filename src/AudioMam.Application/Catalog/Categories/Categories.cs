using AudioMam.Application.Abstractions;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;

namespace AudioMam.Application.Catalog.Categories;

/// <summary>Category taxonomy node with nested children (contract `CategoryNode`).</summary>
public sealed record CategoryNodeDto(Guid Id, string Name, bool IsSystem, IReadOnlyList<CategoryNodeDto> Children);

public sealed record StatusDto(Guid Id, string Code, bool IsInitial, bool IsProtected);

public sealed record CreateCategoryCommand(string Name, Guid? ParentId);

/// <summary>Creates a taxonomy node (root when no parent), enforcing sibling uniqueness and depth (FR-008).</summary>
public sealed class CreateCategoryHandler(ICategoryRepository categories, IUnitOfWork uow)
{
    public async Task<CategoryNodeDto> ExecuteAsync(CreateCategoryCommand cmd, CancellationToken ct)
    {
        var name = CategoryName.Create(cmd.Name);

        Category? parent = null;
        if (cmd.ParentId is { } parentId)
        {
            parent = await categories.GetAsync(new CategoryId(parentId), ct)
                     ?? throw new CategoryNotFoundException(parentId);
        }

        if (await categories.ExistsWithNameAsync(parent?.Id, name.ComparisonKey, ct))
            throw new DuplicateCategoryNameException(name.Value);

        var node = parent is null ? Category.CreateRoot(name) : Category.CreateChild(parent, name);

        await categories.AddAsync(node, ct);
        await uow.SaveChangesAsync(ct);

        return new CategoryNodeDto(node.Id.Value, node.Name.Value, node.IsSystem, []);
    }
}

public sealed record RenameCategoryCommand(Guid CategoryId, string Name);

/// <summary>Renames a taxonomy node (system nodes refused); sibling uniqueness re-checked.</summary>
public sealed class RenameCategoryHandler(ICategoryRepository categories, IUnitOfWork uow)
{
    public async Task ExecuteAsync(RenameCategoryCommand cmd, CancellationToken ct)
    {
        var node = await categories.GetAsync(new CategoryId(cmd.CategoryId), ct)
                   ?? throw new CategoryNotFoundException(cmd.CategoryId);
        if (node.IsSystem)
            throw new SystemCategoryException(cmd.CategoryId);

        var name = CategoryName.Create(cmd.Name);
        if (name.ComparisonKey != node.Name.ComparisonKey
            && await categories.ExistsWithNameAsync(node.ParentId, name.ComparisonKey, ct))
        {
            throw new DuplicateCategoryNameException(name.Value);
        }

        node.Rename(name);
        await categories.UpdateAsync(node, ct);
        await uow.SaveChangesAsync(ct);
    }
}

public sealed record DeleteCategoryCommand(Guid CategoryId);

/// <summary>Deletes a taxonomy node — refused while it has children or live file references
/// (FR-010), and always for the protected system node.</summary>
public sealed class DeleteCategoryHandler(ICategoryRepository categories, IUnitOfWork uow)
{
    public async Task ExecuteAsync(DeleteCategoryCommand cmd, CancellationToken ct)
    {
        var id = new CategoryId(cmd.CategoryId);
        var node = await categories.GetAsync(id, ct)
                   ?? throw new CategoryNotFoundException(cmd.CategoryId);
        if (node.IsSystem)
            throw new SystemCategoryException(cmd.CategoryId);
        if (await categories.HasChildrenAsync(id, ct) || await categories.IsReferencedByLiveFilesAsync(id, ct))
            throw new CategoryInUseException(cmd.CategoryId);

        await categories.DeleteAsync(id, ct);
        await uow.SaveChangesAsync(ct);
    }
}

/// <summary>Returns the full taxonomy as a tree (roots with nested children).</summary>
public sealed class ListCategoriesHandler(ICategoryRepository categories)
{
    public async Task<IReadOnlyList<CategoryNodeDto>> ExecuteAsync(CancellationToken ct)
    {
        var all = await categories.GetAllAsync(ct);
        var byParent = all.ToLookup(c => c.ParentId);
        return BuildLevel(byParent, parent: null);

        static IReadOnlyList<CategoryNodeDto> BuildLevel(
            ILookup<CategoryId?, Category> byParent, CategoryId? parent)
            => byParent[parent]
                .OrderBy(c => c.Name.Value, StringComparer.Ordinal)
                .Select(c => new CategoryNodeDto(c.Id.Value, c.Name.Value, c.IsSystem, BuildLevel(byParent, c.Id)))
                .ToList();
    }
}

/// <summary>Returns the fixed, system-defined status set (FR-009).</summary>
public sealed class ListStatusesHandler(IReferenceDataReader references)
{
    public async Task<IReadOnlyList<StatusDto>> ExecuteAsync(CancellationToken ct)
    {
        var statuses = await references.ListStatusesAsync(ct);
        return statuses.Select(s => new StatusDto(s.Id.Value, s.Code, s.IsInitial, s.IsProtected)).ToList();
    }
}
