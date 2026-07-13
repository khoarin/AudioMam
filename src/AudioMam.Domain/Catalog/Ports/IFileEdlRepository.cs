using AudioMam.Domain.Catalog.ValueObjects;

namespace AudioMam.Domain.Catalog.Ports;

/// <summary>A referencing virtual EDL file's identity + name (the trash-warning dialog's detail).</summary>
public sealed record EdlReferrer(FileId FileId, string Name);

/// <summary>
/// Port: the virtual-EDL side tables of a kind=edl catalog file (Sprint 22, feature 032, US4) —
/// the VERBATIM envelope (<c>catalog.file_edl</c>) and its CLIENT-SUPPLIED catalog source
/// references (<c>catalog.file_edl_references</c>, clarification Q11: the server never parses the
/// envelope to derive them). Declared in Domain, Dapper adapter in Infrastructure.
/// </summary>
public interface IFileEdlRepository
{
    /// <summary>Insert or replace the file's stored envelope (create + in-place re-save, Q8).</summary>
    Task UpsertDocumentAsync(FileId fileId, EdlDocument document, DateTimeOffset now, CancellationToken ct);

    /// <summary>Replace the file's reference list with the client-supplied source ids.</summary>
    Task ReplaceReferencesAsync(FileId fileId, IReadOnlyCollection<FileId> sourceFileIds, CancellationToken ct);

    /// <summary>The stored envelope, or null when the file has none (not an EDL file).</summary>
    Task<EdlDocument?> GetDocumentAsync(FileId fileId, CancellationToken ct);

    /// <summary>Does any LIVE virtual EDL file reference this source? (the trash constraint, Q11).</summary>
    Task<bool> HasReferencesToFileAsync(FileId sourceFileId, CancellationToken ct);

    /// <summary>The live virtual EDL files referencing this source — the warning dialog's detail.</summary>
    Task<IReadOnlyList<EdlReferrer>> ListReferencingAsync(FileId sourceFileId, CancellationToken ct);

    /// <summary>Does any live virtual EDL reference ANY of these sources? (folder-delete check).</summary>
    Task<bool> AnyReferencedAsync(IReadOnlyCollection<FileId> sourceFileIds, CancellationToken ct);

    /// <summary>Does any live virtual EDL OUTSIDE the folder subtree reference a live file INSIDE
    /// it? (the folder-delete warn — an EDL inside the subtree dies with it and never warns).</summary>
    Task<bool> HasExternalReferencesToSubtreeAsync(FolderId subtreeRoot, CancellationToken ct);

    /// <summary>Duplicate the source EDL file's document + references onto a copy (Sprint-10 copy
    /// of a kind=edl file — data-model §4.1). No-op when the source has no document.</summary>
    Task CopyAsync(FileId source, FileId target, DateTimeOffset now, CancellationToken ct);
}
