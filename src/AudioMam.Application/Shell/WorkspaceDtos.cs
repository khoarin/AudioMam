using System.Text.Json;

namespace AudioMam.Application.Shell;

/// <summary>Flat response DTOs for the Workspaces API (hand-mapped per back-end §VI — no AutoMapper).
/// The selector listing carries summaries only; the snapshot travels on GET-by-id (switch/sign-in).</summary>
public sealed record WorkspaceSummaryDto(Guid Id, string Name, bool IsDefault, DateTimeOffset UpdatedAt);

/// <summary>Full workspace incl. the snapshot envelope, exposed as a raw JSON element so the API
/// returns the client-owned document verbatim (never string-escaped).</summary>
public sealed record WorkspaceDto(
    Guid Id,
    string Name,
    bool IsDefault,
    DateTimeOffset UpdatedAt,
    JsonElement Snapshot,
    DateTimeOffset CreatedAt);

/// <summary>The per-user last-active pointer (FR-007/FR-013); since Sprint 9 also the browser
/// display-mode preference (null = client default, "detail").</summary>
public sealed record WorkspaceUiStateDto(
    Guid? ActiveWorkspaceId, bool ActiveIsBuiltin, string? BrowserDisplayMode);
