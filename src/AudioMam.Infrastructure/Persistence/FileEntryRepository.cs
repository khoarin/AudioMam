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
        public string Kind { get; set; } = "audio";
        public bool IsDeleted { get; set; }
        public DateTime? DeletedAt { get; set; }
        public string? Description { get; set; }
        public string? Author { get; set; }
        public string? Editor { get; set; }
        public string? Source { get; set; }
        public Guid? LanguageId { get; set; }
        public DateTime? AirAt { get; set; }
        public string[]? Keywords { get; set; }
        public string? Format { get; set; }
        public long? DurationMs { get; set; }
        public int? SampleRateHz { get; set; }
        public short? Channels { get; set; }
        public short? BitDepth { get; set; }
        public int? BitRateKbps { get; set; }
        public long? SizeBytes { get; set; }
        public string? SourceFileName { get; set; }
    }

    private static FileEntry Map(FileRow r) => FileEntry.Reconstitute(
        new FileId(r.Id), new FolderId(r.FolderId), FileName.Create(r.Name), FileTitle.Create(r.Title),
        new UserId(r.OwnerId), new GroupId(r.GroupId), new CategoryId(r.CategoryId), new StatusId(r.StatusId),
        r.IsDeleted, r.DeletedAt is { } d ? new DateTimeOffset(DateTime.SpecifyKind(d, DateTimeKind.Utc)) : null,
        r.Format is null
            ? null
            : MediaInfo.Create(MediaFormat.FromWire(r.Format), r.DurationMs!.Value, r.SampleRateHz!.Value,
                r.Channels!.Value, r.BitDepth, r.BitRateKbps, r.SizeBytes!.Value, r.SourceFileName!),
        description: MetadataText.Create(r.Description, "Description", MetadataText.DescriptionMaxLength),
        author: MetadataText.Create(r.Author, "Author", MetadataText.ShortMaxLength),
        editor: MetadataText.Create(r.Editor, "Editor", MetadataText.ShortMaxLength),
        source: MetadataText.Create(r.Source, "Source", MetadataText.ShortMaxLength),
        language: r.LanguageId is { } lang ? new LanguageId(lang) : null,
        airAt: r.AirAt is { } air
            ? AirTime.Create(new DateTimeOffset(DateTime.SpecifyKind(air, DateTimeKind.Utc)))
            : null,
        keywords: (r.Keywords ?? []).Select(Keyword.Create).ToArray(),
        kind: FileKinds.FromWire(r.Kind));

    private const string SelectColumns =
        "f.id AS Id, f.folder_id AS FolderId, f.name AS Name, f.title AS Title, f.owner_id AS OwnerId, " +
        "f.group_id AS GroupId, f.category_id AS CategoryId, f.status_id AS StatusId, " +
        "f.is_deleted AS IsDeleted, f.deleted_at AS DeletedAt, f.kind AS Kind, " +
        "f.description AS Description, f.author AS Author, f.editor AS Editor, f.source AS Source, " +
        "f.language_id AS LanguageId, f.air_at AS AirAt, " +
        "(SELECT COALESCE(array_agg(k.keyword ORDER BY k.keyword), '{}') " +
        " FROM catalog.file_keywords k WHERE k.file_id = f.id) AS Keywords, " +
        "m.format AS Format, m.duration_ms AS DurationMs, m.sample_rate_hz AS SampleRateHz, " +
        "m.channels AS Channels, m.bit_depth AS BitDepth, m.bit_rate_kbps AS BitRateKbps, " +
        "m.size_bytes AS SizeBytes, m.source_file_name AS SourceFileName";

    public async Task<FileEntry?> GetAsync(FileId id, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var row = await conn.QuerySingleOrDefaultAsync<FileRow>(new CommandDefinition(
            $"SELECT {SelectColumns} FROM catalog.files f " +
            "LEFT JOIN catalog.file_media m ON m.file_id = f.id " +
            "WHERE f.id = @id AND f.is_deleted = false",
            new { id = id.Value }, session.Transaction, cancellationToken: ct));
        return row is null ? null : Map(row);
    }

    public async Task<FileEntry?> GetIncludingDeletedAsync(FileId id, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var row = await conn.QuerySingleOrDefaultAsync<FileRow>(new CommandDefinition(
            $"SELECT {SelectColumns} FROM catalog.files f " +
            "LEFT JOIN catalog.file_media m ON m.file_id = f.id " +
            "WHERE f.id = @id",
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

    public async Task<bool> ExistsShownNameAsync(FolderId folderId, string comparisonKey, CancellationToken ct)
    {
        // One uniqueness domain per folder (017 FR-006, research D2): live file names UNION the
        // shown (root) names of the links the folder holds.
        var conn = await session.GetConnectionAsync(ct);
        return await conn.ExecuteScalarAsync<bool>(new CommandDefinition(
            "SELECT EXISTS (" +
            "  SELECT 1 FROM catalog.files " +
            "  WHERE folder_id = @folder AND name_key = @key AND is_deleted = false " +
            "  UNION ALL " +
            "  SELECT 1 FROM catalog.file_links l " +
            "  JOIN catalog.files rf ON rf.id = l.file_id " +
            "  WHERE l.folder_id = @folder AND rf.name_key = @key AND rf.is_deleted = false)",
            new { folder = folderId.Value, key = comparisonKey }, session.Transaction, cancellationToken: ct));
    }

    public async Task AddAsync(FileEntry file, CancellationToken ct)
    {
        // Savepoint-protected insert: a unique-violation aborts only the savepoint, not the whole
        // transaction, so the Sprint 9 import can retry with the next uniquified name in-place.
        var tx = await session.BeginTransactionAsync(ct);
        await tx.SaveAsync("file_insert", ct);
        try
        {
            await tx.Connection!.ExecuteAsync(new CommandDefinition(
                "INSERT INTO catalog.files " +
                "(id, folder_id, name, name_key, title, owner_id, group_id, category_id, status_id, kind, is_deleted) " +
                "VALUES (@id, @folderId, @name, @nameKey, @title, @ownerId, @groupId, @categoryId, @statusId, @kind, false)",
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
                    kind = FileKinds.ToWire(file.Kind),
                },
                tx, cancellationToken: ct));
            await tx.ReleaseAsync("file_insert", ct);
        }
        catch (PostgresException ex) when (
            ex.SqlState == PostgresErrorCodes.UniqueViolation && ex.ConstraintName == UniqueNameIndex)
        {
            await tx.RollbackAsync("file_insert", ct);
            throw new DuplicateFileNameException(file.Name.Value);
        }
    }

    public async Task UpdateAsync(FileEntry file, CancellationToken ct)
    {
        // One statement covers every Sprint 10 lifecycle mutation (rename / move / trash /
        // restore); the partial unique index backstops name collisions like AddAsync.
        var tx = await session.BeginTransactionAsync(ct);
        await tx.SaveAsync("file_update", ct);
        try
        {
            await tx.Connection!.ExecuteAsync(new CommandDefinition(
                "UPDATE catalog.files SET folder_id = @folderId, name = @name, name_key = @nameKey, " +
                "is_deleted = @isDeleted, deleted_at = @deletedAt WHERE id = @id",
                new
                {
                    id = file.Id.Value,
                    folderId = file.FolderId.Value,
                    name = file.Name.Value,
                    nameKey = file.Name.ComparisonKey,
                    isDeleted = file.IsDeleted,
                    deletedAt = file.DeletedAt,
                },
                tx, cancellationToken: ct));
            await tx.ReleaseAsync("file_update", ct);
        }
        catch (PostgresException ex) when (
            ex.SqlState == PostgresErrorCodes.UniqueViolation && ex.ConstraintName == UniqueNameIndex)
        {
            await tx.RollbackAsync("file_update", ct);
            throw new DuplicateFileNameException(file.Name.Value);
        }
    }

    public async Task UpdateMetadataAsync(FileEntry file, CancellationToken ct)
    {
        // One AM form save (feature 018 FR-002/FR-003): the descriptive fields and the status in
        // one UPDATE, plus the keyword set replaced atomically — all in the ambient transaction,
        // so the history entry the use case appends commits with the change (research §2, SC-002).
        var tx = await session.BeginTransactionAsync(ct);
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            "UPDATE catalog.files SET title = @title, group_id = @groupId, category_id = @categoryId, " +
            "status_id = @statusId, description = @description, author = @author, editor = @editor, " +
            "source = @source, language_id = @languageId, air_at = @airAt WHERE id = @id",
            new
            {
                id = file.Id.Value,
                title = file.Title?.Value,
                groupId = file.GroupId.Value,
                categoryId = file.CategoryId.Value,
                statusId = file.StatusId.Value,
                description = file.Description?.Value,
                author = file.Author?.Value,
                editor = file.Editor?.Value,
                source = file.Source?.Value,
                languageId = file.LanguageId?.Value,
                airAt = file.AirAt?.Value,
            },
            tx, cancellationToken: ct));

        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            "DELETE FROM catalog.file_keywords WHERE file_id = @id",
            new { id = file.Id.Value }, tx, cancellationToken: ct));
        foreach (var keyword in file.Keywords)
        {
            await tx.Connection!.ExecuteAsync(new CommandDefinition(
                "INSERT INTO catalog.file_keywords (file_id, keyword, keyword_key) " +
                "VALUES (@id, @keyword, @key)",
                new { id = file.Id.Value, keyword = keyword.Value, key = keyword.ComparisonKey },
                tx, cancellationToken: ct));
        }
    }
}
