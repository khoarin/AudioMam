using AudioMam.Domain.Shell.ValueObjects;

namespace AudioMam.Domain.Shell;

/// <summary>
/// The per-user last-active workspace pointer (FR-007/FR-013). Value semantics:
/// <list type="bullet">
/// <item>ActiveWorkspaceId set → that workspace was last active;</item>
/// <item>null + ActiveIsBuiltin → the user explicitly chose the built-in default;</item>
/// <item>null + !ActiveIsBuiltin → unset — the client walks the fallback chain
/// (designated default → built-in default).</item>
/// </list>
/// Since Sprint 9 it also carries the per-user browser display-mode preference
/// (<c>detail</c> | <c>mosaic</c> | <c>snippet</c>; null = client default).
/// </summary>
public sealed record WorkspaceUiState(
    WorkspaceId? ActiveWorkspaceId, bool ActiveIsBuiltin, string? BrowserDisplayMode = null)
{
    public static readonly IReadOnlySet<string> DisplayModes =
        new HashSet<string>(["detail", "mosaic", "snippet"]);

    public static WorkspaceUiState Unset { get; } = new(null, ActiveIsBuiltin: false);
}
