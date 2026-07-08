using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Domain.Catalog.Ports;

/// <summary>
/// Port: persistence of a file entry's media metadata (the <c>catalog.file_media</c> row,
/// 1:0..1 with the entry — absence means an empty entry). Writes participate in the same
/// unit of work as the <c>FileEntry</c> insert so import is atomic (FR-012).
/// </summary>
public interface IFileMediaRepository
{
    Task AddAsync(FileId fileId, MediaInfo media, UserId importedBy, CancellationToken ct);

    Task<MediaInfo?> GetAsync(FileId fileId, CancellationToken ct);
}
