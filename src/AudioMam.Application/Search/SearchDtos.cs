using System.Text.Json;

namespace AudioMam.Application.Search;

/// <summary>Flat response DTOs for the Search context API (Sprint 14, feature 022) — hand-mapped per
/// back-end §VI. Mirrors docs/api/audiomam-api.openapi.yaml.</summary>

public sealed record ResultSortDto(string Field, string Direction);

public sealed record ResultViewPreferenceDto(IReadOnlyList<string> Columns, ResultSortDto Sort);

/// <summary>A saved search profile incl. its definition envelope, exposed as a raw JSON element so the
/// API returns the client-owned document verbatim (never string-escaped).</summary>
public sealed record SearchProfileDto(
    Guid Id,
    string Name,
    JsonElement Definition,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt);

/// <summary>One search-history entry (Sprint 14, feature 022 FR-016). Definition is the raw client-owned
/// envelope, returned verbatim for re-run.</summary>
public sealed record SearchHistoryEntryDto(Guid Id, JsonElement Definition, DateTimeOffset ExecutedAt);

/// <summary>The caller's history, bucketed into rolling windows (Sprint 14, FR-016), most-recent first.</summary>
public sealed record SearchHistoryResponseDto(
    IReadOnlyList<SearchHistoryEntryDto> Today,
    IReadOnlyList<SearchHistoryEntryDto> Last7Days,
    IReadOnlyList<SearchHistoryEntryDto> Last30Days);
