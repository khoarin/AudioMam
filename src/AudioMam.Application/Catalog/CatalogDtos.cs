namespace AudioMam.Application.Catalog;

/// <summary>Flat response DTOs for the Catalog API (hand-mapped per back-end §VI — no AutoMapper).</summary>
public sealed record FolderDto(Guid Id, string Name, Guid? ParentId, Guid OwnerId, bool IsPersonal);

public sealed record FileDto(
    Guid Id,
    Guid FolderId,
    string Name,
    string? Title,
    Guid OwnerId,
    Guid GroupId,
    Guid CategoryId,
    Guid StatusId);

public sealed record FolderContentsDto(
    IReadOnlyList<FolderDto> Folders,
    IReadOnlyList<FileDto> Files);
