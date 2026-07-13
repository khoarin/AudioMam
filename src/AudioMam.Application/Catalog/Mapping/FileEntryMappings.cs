using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.ValueObjects;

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
        file.StatusId.Value,
        file.Media.ToDto(),
        LinkId: null,
        Description: file.Description?.Value,
        Author: file.Author?.Value,
        Editor: file.Editor?.Value,
        Source: file.Source?.Value,
        LanguageId: file.LanguageId?.Value,
        AirAt: file.AirAt?.Value,
        Keywords: file.Keywords.Select(k => k.Value).ToList(),
        Kind: FileKinds.ToWire(file.Kind));

    public static LanguageDto ToDto(this Language language)
        => new(language.Id.Value, language.Code, language.Name);

    public static MediaDto? ToDto(this MediaInfo? media) => media is null
        ? null
        : new MediaDto(
            media.Format.Wire,
            media.DurationMs,
            media.SampleRateHz,
            media.Channels,
            media.BitDepth,
            media.BitRateKbps,
            media.SizeBytes,
            media.SourceFileName);
}
