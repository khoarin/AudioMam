using AudioMam.Application.Abstractions;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Identity.Ports;

namespace AudioMam.Application.Identity.Groups;

public sealed record GroupDto(Guid Id, string Name, IReadOnlyList<Guid> MemberIds);

public sealed record CreateGroupCommand(string Name);

/// <summary>Creates a group (open to any authorized user this sprint — clarification 1).</summary>
public sealed class CreateGroupHandler(IGroupRepository groups, IUnitOfWork uow)
{
    public async Task<GroupDto> ExecuteAsync(CreateGroupCommand cmd, CancellationToken ct)
    {
        var name = GroupName.Create(cmd.Name);
        if (await groups.ExistsWithNameAsync(name.ComparisonKey, ct))
            throw new DuplicateGroupNameException(name.Value);

        var group = Group.Create(name);
        await groups.AddAsync(group, ct);
        await uow.SaveChangesAsync(ct);

        return group.ToDto();
    }
}

public sealed record AddGroupMemberCommand(Guid GroupId, Guid UserId);

/// <summary>Adds a user to a group (idempotent, FR-007).</summary>
public sealed class AddGroupMemberHandler(IGroupRepository groups, IUnitOfWork uow)
{
    public async Task ExecuteAsync(AddGroupMemberCommand cmd, CancellationToken ct)
    {
        var group = await groups.GetAsync(new GroupId(cmd.GroupId), ct)
                    ?? throw new GroupNotFoundException(cmd.GroupId);
        var user = new UserId(cmd.UserId);
        if (!await groups.UserExistsAsync(user, ct))
            throw new UserNotFoundException(cmd.UserId);

        group.AddMember(user);
        await groups.UpdateAsync(group, ct);
        await uow.SaveChangesAsync(ct);
    }
}

public sealed record RemoveGroupMemberCommand(Guid GroupId, Guid UserId);

/// <summary>Removes a user from a group (idempotent; content the user owns is unaffected).</summary>
public sealed class RemoveGroupMemberHandler(IGroupRepository groups, IUnitOfWork uow)
{
    public async Task ExecuteAsync(RemoveGroupMemberCommand cmd, CancellationToken ct)
    {
        var group = await groups.GetAsync(new GroupId(cmd.GroupId), ct)
                    ?? throw new GroupNotFoundException(cmd.GroupId);

        group.RemoveMember(new UserId(cmd.UserId));
        await groups.UpdateAsync(group, ct);
        await uow.SaveChangesAsync(ct);
    }
}

/// <summary>Lists all groups with membership.</summary>
public sealed class ListGroupsHandler(IGroupRepository groups)
{
    public async Task<IReadOnlyList<GroupDto>> ExecuteAsync(CancellationToken ct)
    {
        var all = await groups.GetAllAsync(ct);
        return all.OrderBy(g => g.Name.Value, StringComparer.Ordinal).Select(g => g.ToDto()).ToList();
    }
}

internal static class GroupMappings
{
    public static GroupDto ToDto(this Group group) => new(
        group.Id.Value,
        group.Name.Value,
        group.Members.Select(m => m.Value).OrderBy(v => v).ToList());
}
