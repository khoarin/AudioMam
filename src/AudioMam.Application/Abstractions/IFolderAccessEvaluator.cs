using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Abstractions;

/// <summary>Effective rights of an actor on a folder (owner ⇒ full; else grants + memberships
/// through <see cref="FolderAccessPolicy"/>). Every catalog use case consults this (FR-013).</summary>
public interface IFolderAccessEvaluator
{
    Task<IReadOnlySet<AccessRight>> GetEffectiveRightsAsync(UserId actor, Folder folder, CancellationToken ct);
}
