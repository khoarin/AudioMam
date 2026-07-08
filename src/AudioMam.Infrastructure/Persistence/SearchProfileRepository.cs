using AudioMam.Domain.Identity;
using AudioMam.Domain.Search;
using AudioMam.Domain.Search.Ports;
using AudioMam.Domain.Search.ValueObjects;
using Dapper;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>
/// Dapper adapter for the <see cref="ISearchProfileRepository"/> port (Sprint 14, feature 022). Raw SQL
/// stays in Infrastructure; the Domain remains persistence-ignorant. Rides the shared
/// <see cref="CatalogSession"/>/unit of work. Every statement is owner-scoped (FR-015). Mirrors the
/// workspace repository; the <c>ux_search_profiles_owner_namekey</c> index backs the upsert-on-name rule.
/// </summary>
public sealed class SearchProfileRepository(CatalogSession session) : ISearchProfileRepository
{
    private sealed class ProfileRow
    {
        public Guid Id { get; set; }
        public Guid OwnerId { get; set; }
        public string Name { get; set; } = string.Empty;
        public string Definition { get; set; } = string.Empty;
        public DateTime CreatedAt { get; set; }
        public DateTime UpdatedAt { get; set; }
    }

    private static SearchProfile Map(ProfileRow r) => SearchProfile.Reconstitute(
        new SearchProfileId(r.Id), new UserId(r.OwnerId), ProfileName.Create(r.Name),
        SearchDefinition.Create(r.Definition), AsUtc(r.CreatedAt), AsUtc(r.UpdatedAt));

    private static DateTimeOffset AsUtc(DateTime value) => new(DateTime.SpecifyKind(value, DateTimeKind.Utc));

    private const string SelectColumns =
        "id AS Id, owner_id AS OwnerId, name AS Name, definition::text AS Definition, " +
        "created_at AS CreatedAt, updated_at AS UpdatedAt";

    public async Task<SearchProfile?> GetAsync(UserId owner, SearchProfileId id, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var row = await conn.QuerySingleOrDefaultAsync<ProfileRow>(new CommandDefinition(
            $"SELECT {SelectColumns} FROM search.profiles WHERE id = @id AND owner_id = @owner",
            new { id = id.Value, owner = owner.Value }, session.Transaction, cancellationToken: ct));
        return row is null ? null : Map(row);
    }

    public async Task<IReadOnlyList<SearchProfile>> ListAsync(UserId owner, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var rows = await conn.QueryAsync<ProfileRow>(new CommandDefinition(
            $"SELECT {SelectColumns} FROM search.profiles WHERE owner_id = @owner ORDER BY updated_at DESC, name",
            new { owner = owner.Value }, session.Transaction, cancellationToken: ct));
        return rows.Select(Map).ToList();
    }

    public async Task<int> CountAsync(UserId owner, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        return await conn.ExecuteScalarAsync<int>(new CommandDefinition(
            "SELECT COUNT(*) FROM search.profiles WHERE owner_id = @owner",
            new { owner = owner.Value }, session.Transaction, cancellationToken: ct));
    }

    public async Task<SearchProfile?> FindByNameAsync(UserId owner, string comparisonKey, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var row = await conn.QuerySingleOrDefaultAsync<ProfileRow>(new CommandDefinition(
            $"SELECT {SelectColumns} FROM search.profiles WHERE owner_id = @owner AND name_key = @key",
            new { owner = owner.Value, key = comparisonKey }, session.Transaction, cancellationToken: ct));
        return row is null ? null : Map(row);
    }

    public async Task<bool> ExistsWithNameAsync(
        UserId owner, string comparisonKey, SearchProfileId excludeId, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        return await conn.ExecuteScalarAsync<bool>(new CommandDefinition(
            "SELECT EXISTS (SELECT 1 FROM search.profiles " +
            "WHERE owner_id = @owner AND name_key = @key AND id <> @exclude)",
            new { owner = owner.Value, key = comparisonKey, exclude = excludeId.Value },
            session.Transaction, cancellationToken: ct));
    }

    public async Task AddAsync(SearchProfile profile, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            "INSERT INTO search.profiles (id, owner_id, name, name_key, definition, created_at, updated_at) " +
            "VALUES (@id, @ownerId, @name, @nameKey, @definition::jsonb, @createdAt, @updatedAt)",
            Params(profile), tx, cancellationToken: ct));
    }

    public async Task UpdateAsync(SearchProfile profile, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            "UPDATE search.profiles SET name = @name, name_key = @nameKey, definition = @definition::jsonb, " +
            "updated_at = @updatedAt WHERE id = @id AND owner_id = @ownerId",
            Params(profile), tx, cancellationToken: ct));
    }

    public async Task DeleteAsync(UserId owner, SearchProfileId id, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            "DELETE FROM search.profiles WHERE id = @id AND owner_id = @owner",
            new { id = id.Value, owner = owner.Value }, tx, cancellationToken: ct));
    }

    private static object Params(SearchProfile profile) => new
    {
        id = profile.Id.Value,
        ownerId = profile.OwnerId.Value,
        name = profile.Name.Value,
        nameKey = profile.Name.ComparisonKey,
        definition = profile.Definition.Json,
        createdAt = profile.CreatedAt,
        updatedAt = profile.UpdatedAt,
    };
}
