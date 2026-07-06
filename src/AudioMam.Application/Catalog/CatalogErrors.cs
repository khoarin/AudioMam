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

/// <summary>Expected application failure: the requested file entry does not exist (or is deleted).</summary>
public sealed class FileEntryNotFoundException(Guid fileId)
    : Exception($"File '{fileId}' was not found.")
{
    public Guid FileId { get; } = fileId;
}

/// <summary>Expected application failure: a live file in the folder already uses this name (FR-003).</summary>
public sealed class DuplicateFileNameException(string name)
    : Exception($"A file named '{name}' already exists in this folder.")
{
    public string Name { get; } = name;
}

/// <summary>Expected application failure: a metadata reference (group / category / status) does
/// not resolve to an existing value (FR-010).</summary>
public sealed class UnknownReferenceException(string kind, Guid id)
    : Exception($"The referenced {kind} '{id}' does not exist.")
{
    public string Kind { get; } = kind;
    public Guid ReferenceId { get; } = id;
}

/// <summary>Expected application failure: the requested taxonomy node does not exist.</summary>
public sealed class CategoryNotFoundException(Guid categoryId)
    : Exception($"Category '{categoryId}' was not found.")
{
    public Guid CategoryId { get; } = categoryId;
}

/// <summary>Expected application failure: a sibling node already uses this name (FR-008).</summary>
public sealed class DuplicateCategoryNameException(string name)
    : Exception($"A category named '{name}' already exists at this level.")
{
    public string Name { get; } = name;
}

/// <summary>Expected application failure: the node has children or live file references (FR-010).</summary>
public sealed class CategoryInUseException(Guid categoryId)
    : Exception($"Category '{categoryId}' has children or is referenced by live files and cannot be deleted.")
{
    public Guid CategoryId { get; } = categoryId;
}

/// <summary>Expected application failure: the protected system node cannot be renamed or deleted.</summary>
public sealed class SystemCategoryException(Guid categoryId)
    : Exception($"Category '{categoryId}' is a protected system node.")
{
    public Guid CategoryId { get; } = categoryId;
}

/// <summary>Expected application failure: the actor can see the target but lacks the required
/// right for the action (FR-013). Invisible targets use not-found instead (no existence leak).</summary>
public sealed class AccessDeniedException(Guid folderId)
    : Exception($"Access to folder '{folderId}' is denied.")
{
    public Guid FolderId { get; } = folderId;
}
