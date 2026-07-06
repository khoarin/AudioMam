using AudioMam.Domain.Catalog;

namespace AudioMam.Application.Catalog.Mapping;

/// <summary>Hand-written outbound projection (domain → DTO), per back-end §VI.</summary>
public static class FileEntryMappings
{
    public static FileDto ToDto(this FileEntry file) => new(
        file.Id.Value,
        file.FolderId.Value,
        file.Name.Value,
        file.Title?.Value,
        file.OwnerId.Value,
        file.GroupId.Value,
        file.CategoryId.Value,
        file.StatusId.Value);
}
