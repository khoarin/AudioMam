using System.Text.Json;
using AudioMam.Domain.Editor;

namespace AudioMam.Application.Editor.Mapping;

/// <summary>Hand-written aggregate → DTO mappings (back-end §VI: domain types stay inside).</summary>
public static class EditMappings
{
    public static EditDto ToDto(this Edit edit)
    {
        // Clone lets the JsonDocument be disposed while the element lives on in the DTO.
        using var document = JsonDocument.Parse(edit.Document.Json);
        return new EditDto(
            edit.Id.Value,
            edit.Name.Value,
            document.RootElement.Clone(),
            edit.CreatedAt,
            edit.UpdatedAt);
    }

    public static EditSummaryDto ToSummaryDto(this Edit edit)
        => new(edit.Id.Value, edit.Name.Value, edit.UpdatedAt);
}
