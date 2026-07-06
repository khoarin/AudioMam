using AudioMam.Application.Identity;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Identity.Ports;
using Dapper;
using Npgsql;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>
/// Dapper adapter for the <see cref="IGroupRepository"/> port. Membership persists with the
/// aggregate (rewritten on update — groups are small at this tier). The unique name key is the
/// concurrency backstop for FR-007.
/// </summary>
public sealed class GroupRepository(CatalogSession session) : IGroupRepository
{
    private sealed class GroupRow
    {
        public Guid Id { get; set; }
        public string Name { get; set; } = string.Empty;
    }

    public async Task<Group?> GetAsync(GroupId id, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var row = await conn.QuerySingleOrDefaultAsync<GroupRow>(new CommandDefinition(
            "SELECT id AS Id, name AS Name FROM identity.groups WHERE id = @id",
            new { id = id.Value }, session.Transaction, cancellationToken: ct));
        if (row is null)
            return null;

        var members = await conn.QueryAsync<Guid>(new CommandDefinition(
            "SELECT user_id FROM identity.group_members WHERE group_id = @id",
            new { id = id.Value }, session.Transaction, cancellationToken: ct));
        return Group.Reconstitute(new GroupId(row.Id), GroupName.Create(row.Name),
            members.Select(m => new UserId(m)));
    }

    public async Task<bool> ExistsWithNameAsync(string comparisonKey, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        return await conn.ExecuteScalarAsync<bool>(new CommandDefinition(
            "SELECT EXISTS (SELECT 1 FROM identity.groups WHERE name_key = @key)",
            new { key = comparisonKey }, session.Transaction, cancellationToken: ct));
    }

    public async Task<IReadOnlyList<Group>> GetAllAsync(CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var rows = (await conn.QueryAsync<GroupRow>(new CommandDefinition(
            "SELECT id AS Id, name AS Name FROM identity.groups",
            transaction: session.Transaction, cancellationToken: ct))).ToList();

        var memberships = (await conn.QueryAsync<(Guid GroupId, Guid UserId)>(new CommandDefinition(
            "SELECT group_id, user_id FROM identity.group_members",
            transaction: session.Transaction, cancellationToken: ct)))
            .ToLookup(m => m.GroupId, m => new UserId(m.UserId));

        return rows.Select(r => Group.Reconstitute(
            new GroupId(r.Id), GroupName.Create(r.Name), memberships[r.Id])).ToList();
    }

    public async Task<bool> UserExistsAsync(UserId user, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        return await conn.ExecuteScalarAsync<bool>(new CommandDefinition(
            "SELECT EXISTS (SELECT 1 FROM identity.users WHERE id = @id)",
            new { id = user.Value }, session.Transaction, cancellationToken: ct));
    }

    public async Task<IReadOnlyList<GroupId>> GetMembershipsAsync(UserId user, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var ids = await conn.QueryAsync<Guid>(new CommandDefinition(
            "SELECT group_id FROM identity.group_members WHERE user_id = @id",
            new { id = user.Value }, session.Transaction, cancellationToken: ct));
        return ids.Select(id => new GroupId(id)).ToList();
    }

    public async Task AddAsync(Group group, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        try
        {
            await tx.Connection!.ExecuteAsync(new CommandDefinition(
                "INSERT INTO identity.groups (id, name, name_key) VALUES (@id, @name, @nameKey)",
                new { id = group.Id.Value, name = group.Name.Value, nameKey = group.Name.ComparisonKey },
                tx, cancellationToken: ct));
        }
        catch (PostgresException ex) when (ex.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            throw new DuplicateGroupNameException(group.Name.Value);
        }

        await WriteMembersAsync(group, tx, ct);
    }

    public async Task UpdateAsync(Group group, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            "DELETE FROM identity.group_members WHERE group_id = @id",
            new { id = group.Id.Value }, tx, cancellationToken: ct));
        await WriteMembersAsync(group, tx, ct);
    }

    private static async Task WriteMembersAsync(Group group, NpgsqlTransaction tx, CancellationToken ct)
    {
        foreach (var member in group.Members)
        {
            await tx.Connection!.ExecuteAsync(new CommandDefinition(
                "INSERT INTO identity.group_members (group_id, user_id) VALUES (@groupId, @userId) " +
                "ON CONFLICT DO NOTHING",
                new { groupId = group.Id.Value, userId = member.Value }, tx, cancellationToken: ct));
        }
    }
}
