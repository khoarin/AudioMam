using AudioMam.Application.Catalog;

namespace AudioMam.Application.Abstractions;

/// <summary>
/// Read-side port (CQRS read model) for a folder's file entries. Sprint 3 lists files by name only
/// (FR-002); no File aggregate exists yet (audio media/import is Sprint 4), so the read model is a
/// flat projection that bypasses the write-side domain.
/// </summary>
public interface IFolderContentReader
{
    Task<IReadOnlyList<FileDto>> ListFilesAsync(Guid folderId, CancellationToken ct);
}
