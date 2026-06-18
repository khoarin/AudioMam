using AudioMam.Domain.Catalog;

namespace AudioMam.Application.Catalog.Mapping;

/// <summary>
/// Hand-written outbound projection (domain → DTO). Per back-end §VI, flat DTOs are hand-mapped;
/// no mapping library is introduced for them.
/// </summary>
public static class FolderMappings
{
    public static FolderDto ToDto(this Folder folder) => new(
        folder.Id.Value,
        folder.Name.Value,
        folder.ParentId?.Value,
        folder.OwnerId.Value,
        folder.IsPersonal);

    public static IReadOnlyList<FolderDto> ToDtos(this IEnumerable<Folder> folders)
        => folders.Select(f => f.ToDto()).ToList();
}
