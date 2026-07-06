using AudioMam.Application.Abstractions;
using AudioMam.Domain;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.FolderAccess;

public sealed record AccessGrantDto(Guid GroupId, IReadOnlyList<string> Rights);

public sealed record FolderAccessDto(IReadOnlyList<AccessGrantDto> Grants);

public sealed record GetFolderAccessQuery(Guid FolderId, Guid ActorId);

/// <summary>Lists a folder's explicit grants; hidden (not-found) without browse (FR-013).</summary>
public sealed class GetFolderAccessHandler(
    IFolderRepository folders, IFolderAccessReader access, IFolderAccessEvaluator evaluator)
{
    public async Task<FolderAccessDto> ExecuteAsync(GetFolderAccessQuery query, CancellationToken ct)
    {
        var folder = await folders.GetAsync(new FolderId(query.FolderId), ct)
                     ?? throw new FolderNotFoundException(query.FolderId);

        var rights = await evaluator.GetEffectiveRightsAsync(new UserId(query.ActorId), folder, ct);
        if (!rights.Contains(AccessRight.Browse))
            throw new FolderNotFoundException(query.FolderId);

        var grants = await access.GetGrantsAsync(folder.Id, ct);
        return new FolderAccessDto(grants.Select(g => g.ToDto()).ToList());
    }
}

public sealed record SetFolderAccessCommand(Guid FolderId, Guid ActorId, IReadOnlyList<AccessGrantDto> Grants);

/// <summary>Replaces the folder's full grant set atomically — folder owner only (clarification 1);
/// grant groups must exist (FR-010) and rights sets must be valid and non-empty.</summary>
public sealed class SetFolderAccessHandler(
    IFolderRepository folders,
    IReferenceDataReader references,
    IFolderAccessWriter writer,
    IUnitOfWork uow)
{
    public async Task ExecuteAsync(SetFolderAccessCommand cmd, CancellationToken ct)
    {
        var folder = await folders.GetAsync(new FolderId(cmd.FolderId), ct)
                     ?? throw new FolderNotFoundException(cmd.FolderId);
        if (folder.OwnerId.Value != cmd.ActorId)
            throw new AccessDeniedException(cmd.FolderId);

        var grants = new List<AccessGrant>(cmd.Grants.Count);
        foreach (var dto in cmd.Grants)
        {
            var group = new GroupId(dto.GroupId);
            if (!await references.GroupExistsAsync(group, ct))
                throw new UnknownReferenceException("group", dto.GroupId);
            grants.Add(AccessGrant.Create(group, dto.Rights.Select(ParseRight)));
        }

        await writer.ReplaceAsync(folder.Id, grants, ct);
        await uow.SaveChangesAsync(ct);
    }

    private static AccessRight ParseRight(string raw)
        => Enum.TryParse<AccessRight>(raw, ignoreCase: true, out var right)
            ? right
            : throw new DomainException($"Access right '{raw}' is not recognized.");
}

internal static class AccessGrantMappings
{
    public static AccessGrantDto ToDto(this AccessGrant grant) => new(
        grant.Group.Value,
        grant.Rights.OrderBy(r => r).Select(r => r.ToString().ToLowerInvariant()).ToList());
}
