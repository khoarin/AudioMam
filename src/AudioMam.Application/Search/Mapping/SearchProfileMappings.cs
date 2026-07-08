using System.Text.Json;
using AudioMam.Domain.Search;

namespace AudioMam.Application.Search.Mapping;

/// <summary>Hand-written aggregate → DTO mappings (back-end §VI: domain types stay inside).</summary>
public static class SearchProfileMappings
{
    public static SearchProfileDto ToDto(this SearchProfile profile)
    {
        // Clone lets the JsonDocument be disposed while the element lives on in the DTO.
        using var document = JsonDocument.Parse(profile.Definition.Json);
        return new SearchProfileDto(
            profile.Id.Value,
            profile.Name.Value,
            document.RootElement.Clone(),
            profile.CreatedAt,
            profile.UpdatedAt);
    }
}
