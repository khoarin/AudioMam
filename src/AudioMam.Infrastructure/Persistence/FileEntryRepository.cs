using AudioMam.Application.Catalog;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using Dapper;
using Npgsql;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>
/// Dapper adapter for the <see cref="IFileEntryRepository"/> port. Rows map through a private
/// mutable POCO and rehydrate via <see cref="FileEntry.Reconstitute"/> (back-end §VIII). The
/// partial unique index <c>ux_files_folder_namekey</c> is the concurrency backstop for FR-003 —
/// a race loser surfaces as <see cref="DuplicateFileNameException"/>.
/// </summary>
public sealed class FileEntryRepository(CatalogSession session) : IFileEntryRepository
{
    private const string UniqueNameIndex = "ux_files_folder_namekey";

    private sealed class FileRow
    {
        public Guid Id { get; set; }
        public Guid FolderId { get; set; }
        public string Name { get; set; } = string.Empty;
        public string? Title { get; set; }
        public Guid OwnerId { get; set; }
        public Guid GroupId { get; set; }
        public Guid CategoryId { get; set; }
        public Guid StatusId { get; set; }
        public bool IsDeleted { get; set; }
        public DateTime? DeletedAt { get; set; }
    }

    private static FileEntry Map(FileRow r) => FileEntry.Reconstitute(
        new FileId(r.Id), new FolderId(r.FolderId), FileName.Create(r.Name), FileTitle.Create(r.Title),
        new UserId(r.OwnerId), new GroupId(r.GroupId), new CategoryId(r.CategoryId), new StatusId(r.StatusId),
        r.IsDeleted, r.DeletedAt is { } d ? new DateTimeOffset(DateTime.SpecifyKind(d, DateTimeKind.Utc)) : null);

    private const string SelectColumns =
        "id AS Id, folder_id AS FolderId, name AS Name, title AS Title, owner_id AS OwnerId, " +
        "group_id AS GroupId, category_id AS CategoryId, status_id AS StatusId, " +
        "is_deleted AS IsDeleted, deleted_at AS DeletedAt";

    public async Task<FileEntry?> GetAsync(FileId id, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var row = await conn.QuerySingleOrDefaultAsync<FileRow>(new CommandDefinition(
            $"SELECT {SelectColumns} FROM catalog.files WHERE id = @id AND is_deleted = false",
            new { id = id.Value }, session.Transaction, cancellationToken: ct));
        return row is null ? null : Map(row);
    }

    public async Task<bool> ExistsWithNameAsync(FolderId folderId, string comparisonKey, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        return await conn.ExecuteScalarAsync<bool>(new CommandDefinition(
            "SELECT EXISTS (SELECT 1 FROM catalog.files " +
            "WHERE folder_id = @folder AND name_key = @key AND is_deleted = false)",
            new { folder = folderId.Value, key = comparisonKey }, session.Transaction, cancellationToken: ct));
    }

    public async Task AddAsync(FileEntry file, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        try
        {
            await tx.Connection!.ExecuteAsync(new CommandDefinition(
                "INSERT INTO catalog.files " +
                "(id, folder_id, name, name_key, title, owner_id, group_id, category_id, status_id, is_deleted) " +
                "VALUES (@id, @folderId, @name, @nameKey, @title, @ownerId, @groupId, @categoryId, @statusId, false)",
                new
                {
                    id = file.Id.Value,
                    folderId = file.FolderId.Value,
                    name = file.Name.Value,
                    nameKey = file.Name.ComparisonKey,
                    title = file.Title?.Value,
                    ownerId = file.OwnerId.Value,
                    groupId = file.GroupId.Value,
                    categoryId = file.CategoryId.Value,
                    statusId = file.StatusId.Value,
                },
                tx, cancellationToken: ct));
        }
        catch (PostgresException ex) when (
            ex.SqlState == PostgresErrorCodes.UniqueViolation && ex.ConstraintName == UniqueNameIndex)
        {
            throw new DuplicateFileNameException(file.Name.Value);
        }
    }
}
