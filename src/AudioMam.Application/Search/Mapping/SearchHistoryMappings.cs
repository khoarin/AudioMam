using System.Text.Json;
using AudioMam.Domain.Search;

namespace AudioMam.Application.Search.Mapping;

/// <summary>Hand-written history entry → DTO mapping (back-end §VI: domain types stay inside).</summary>
public static class SearchHistoryMappings
{
    public static SearchHistoryEntryDto ToDto(this SearchHistoryEntry entry)
    {
        // Clone lets the JsonDocument be disposed while the element lives on in the DTO.
        using var document = JsonDocument.Parse(entry.Definition.Json);
        return new SearchHistoryEntryDto(entry.Id, document.RootElement.Clone(), entry.ExecutedAt);
    }
}
