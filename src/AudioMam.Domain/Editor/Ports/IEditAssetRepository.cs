using AudioMam.Domain.Editor.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Domain.Editor.Ports;

/// <summary>
/// Repository port for the <see cref="EditAsset"/> aggregate (Sprint 22, feature 032, US2).
/// Declared in Domain, Dapper adapter in Infrastructure. Owner-scoped — an edit asset is private
/// to the editing user (like a saved edit); it is NOT a catalog file. Garbage collection of
/// unreferenced assets is a deferred concern (research §4) — no delete surface this sprint.
/// </summary>
public interface IEditAssetRepository
{
    Task AddAsync(EditAsset asset, CancellationToken ct);

    /// <summary>The owner's asset by id, or null when missing or owned by someone else.</summary>
    Task<EditAsset?> GetAsync(EditAssetId id, UserId owner, CancellationToken ct);
}
