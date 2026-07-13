using System.Text.Json;

namespace AudioMam.Application.Editor;

/// <summary>Flat response DTOs for the Editor context API (Sprint 15, feature 023) — hand-mapped per
/// back-end §VI. Mirrors docs/api/audiomam-api.openapi.yaml.</summary>

/// <summary>A saved edit in the list — id, name, and last-updated only (the document stays off the list
/// to keep it light; FR-014).</summary>
public sealed record EditSummaryDto(Guid Id, string Name, DateTimeOffset UpdatedAt);

/// <summary>A saved edit incl. its EDL envelope, exposed as a raw JSON element so the API returns the
/// client-owned document verbatim (never string-escaped) for reopen (FR-013).</summary>
public sealed record EditDto(
    Guid Id,
    string Name,
    JsonElement Document,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt);
