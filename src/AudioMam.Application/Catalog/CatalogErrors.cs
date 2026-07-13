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

// --- Sprint 10 (feature 017): file operations ---

/// <summary>Expected application failure: the file is already linked into that folder (017 FR-007).</summary>
public sealed class DuplicateLinkException(Guid fileId, Guid folderId)
    : Exception($"File '{fileId}' is already linked into folder '{folderId}'.")
{
    public Guid FileId { get; } = fileId;
    public Guid FolderId { get; } = folderId;
}

/// <summary>Expected application failure: the requested link appearance does not exist.</summary>
public sealed class LinkNotFoundException(Guid linkId)
    : Exception($"Link '{linkId}' was not found.")
{
    public Guid LinkId { get; } = linkId;
}

/// <summary>Expected application failure: a link cannot target the root file's own folder (017 FR-007).</summary>
public sealed class SameFolderLinkException(Guid fileId, Guid folderId)
    : Exception($"File '{fileId}' already lives in folder '{folderId}'; a link there is meaningless.")
{
    public Guid FileId { get; } = fileId;
    public Guid FolderId { get; } = folderId;
}

/// <summary>Expected application failure: a root file with live links cannot be trashed until its
/// links are removed (017 FR-010, clarified deletion constraint).</summary>
public sealed class FileLinkedException(Guid fileId)
    : Exception($"File '{fileId}' is linked into other folders and cannot be deleted while links exist.")
{
    public Guid FileId { get; } = fileId;
}

/// <summary>Expected application failure (feature 032 US4, Q11): a virtual EDL file still
/// references this source — the trash needs the user's explicit confirmation (409 → retry with
/// confirm=true). Carries the referencing EDL names for the warning dialog.</summary>
public sealed class FileReferencedByEdlException(Guid fileId, IReadOnlyList<(Guid Id, string Name)> referencedBy)
    : Exception($"File '{fileId}' is referenced by {referencedBy.Count} virtual EDL file(s).")
{
    public Guid FileId { get; } = fileId;
    public IReadOnlyList<(Guid Id, string Name)> ReferencedBy { get; } = referencedBy;
}

/// <summary>Expected application failure (feature 032 US4): the EDL surface was invoked on a file
/// that is not a virtual EDL (kind=audio).</summary>
public sealed class NotAnEdlFileException(Guid fileId)
    : Exception($"File '{fileId}' is not a virtual EDL file.")
{
    public Guid FileId { get; } = fileId;
}

/// <summary>Expected application failure: the trashed file's original folder is deleted, so the
/// restore is refused (017 FR-011).</summary>
public sealed class RestoreFolderDeletedException(Guid fileId)
    : Exception($"File '{fileId}' cannot be restored because its original folder is deleted.")
{
    public Guid FileId { get; } = fileId;
}

/// <summary>Expected application failure: the folder subtree contains files linked into folders
/// outside it; deleting it would break those links (research D4).</summary>
public sealed class FolderContainsLinkedFilesException(Guid folderId)
    : Exception($"Folder '{folderId}' contains files linked into folders outside it and cannot be deleted while those links exist.")
{
    public Guid FolderId { get; } = folderId;
}

// --- Sprint 11 (feature 018): AM metadata, status & history ---

/// <summary>Expected application failure: the file's current status is protected (e.g. OnAir),
/// so trashing is refused (018 FR-006 — the constraint deferred from Sprint 10).</summary>
public sealed class StatusProtectedException(Guid fileId, string statusCode)
    : Exception($"File '{fileId}' carries the protected status '{statusCode}' and cannot be trashed.")
{
    public Guid FileId { get; } = fileId;
    public string StatusCode { get; } = statusCode;
}

/// <summary>Expected application failure: the referenced language does not exist in the fixed
/// pick-list (018 FR-004).</summary>
public sealed class LanguageNotFoundException(Guid languageId)
    : Exception($"Language '{languageId}' was not found.")
{
    public Guid LanguageId { get; } = languageId;
}

/// <summary>Expected application failure: the file is in the trash — metadata and status are
/// immutable until it is restored (018 FR-011).</summary>
public sealed class FileTrashedException(Guid fileId)
    : Exception($"File '{fileId}' is in the trash and cannot be edited until restored.")
{
    public Guid FileId { get; } = fileId;
}

// --- Sprint 13 (feature 021): full-text search ---

/// <summary>Expected application failure: a search query below the 3-character minimum reached the
/// endpoint directly (021 FR-013). The as-you-type client gates before calling; this covers
/// direct/API callers.</summary>
public sealed class SearchQueryTooShortException(int minimumLength)
    : Exception($"A search query must be at least {minimumLength} characters.")
{
    public int MinimumLength { get; } = minimumLength;
}
