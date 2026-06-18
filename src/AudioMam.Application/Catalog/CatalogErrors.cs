namespace AudioMam.Application.Catalog;

/// <summary>Expected application failure: the requested folder does not exist (or is deleted).</summary>
public sealed class FolderNotFoundException(Guid folderId)
    : Exception($"Folder '{folderId}' was not found.")
{
    public Guid FolderId { get; } = folderId;
}

/// <summary>Expected application failure: a non-deleted sibling already uses this name (FR-006).</summary>
public sealed class DuplicateFolderNameException(string name)
    : Exception($"A folder named '{name}' already exists in this location.")
{
    public string Name { get; } = name;
}
