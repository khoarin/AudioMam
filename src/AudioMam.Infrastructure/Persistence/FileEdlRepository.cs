using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using Dapper;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>
/// Dapper adapter for the <see cref="IFileEdlRepository"/> port (Sprint 22, feature 032, US4):
/// the verbatim envelope (<c>catalog.file_edl</c>) and the client-supplied source references
/// (<c>catalog.file_edl_references</c>). Reference probes consider LIVE (non-trashed) EDL files
/// only — a trashed EDL no longer warns for its sources. Rides the shared session/unit of work.
/// </summary>
public sealed class FileEdlRepository(CatalogSession session) : IFileEdlRepository
{
    public async Task UpsertDocumentAsync(FileId fileId, EdlDocument document, DateTimeOffset now, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        await conn.ExecuteAsync(new CommandDefinition(
            """
            INSERT INTO catalog.file_edl (file_id, document, updated_at)
            VALUES (@fileId, @document::jsonb, @now)
            ON CONFLICT (file_id) DO UPDATE SET document = @document::jsonb, updated_at = @now
            """,
            new { fileId = fileId.Value, document = document.Json, now = now.UtcDateTime },
            session.Transaction, cancellationToken: ct));
    }

    public async Task ReplaceReferencesAsync(FileId fileId, IReadOnlyCollection<FileId> sourceFileIds, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        await conn.ExecuteAsync(new CommandDefinition(
            "DELETE FROM catalog.file_edl_references WHERE file_id = @fileId",
            new { fileId = fileId.Value }, session.Transaction, cancellationToken: ct));
        if (sourceFileIds.Count == 0) return;
        await conn.ExecuteAsync(new CommandDefinition(
            "INSERT INTO catalog.file_edl_references (file_id, source_file_id) " +
            "SELECT @fileId, unnest(@sources) ON CONFLICT DO NOTHING",
            new { fileId = fileId.Value, sources = sourceFileIds.Select(s => s.Value).Distinct().ToArray() },
            session.Transaction, cancellationToken: ct));
    }

    public async Task<EdlDocument?> GetDocumentAsync(FileId fileId, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var json = await conn.ExecuteScalarAsync<string?>(new CommandDefinition(
            "SELECT document::text FROM catalog.file_edl WHERE file_id = @fileId",
            new { fileId = fileId.Value }, session.Transaction, cancellationToken: ct));
        return json is null ? null : EdlDocument.Create(json);
    }

    public async Task<bool> HasReferencesToFileAsync(FileId sourceFileId, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        return await conn.ExecuteScalarAsync<bool>(new CommandDefinition(
            """
            SELECT EXISTS (
                SELECT 1 FROM catalog.file_edl_references r
                JOIN catalog.files f ON f.id = r.file_id AND f.is_deleted = false
                WHERE r.source_file_id = @sourceId)
            """,
            new { sourceId = sourceFileId.Value }, session.Transaction, cancellationToken: ct));
    }

    public async Task<IReadOnlyList<EdlReferrer>> ListReferencingAsync(FileId sourceFileId, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var rows = await conn.QueryAsync<(Guid Id, string Name)>(new CommandDefinition(
            """
            SELECT f.id, f.name FROM catalog.file_edl_references r
            JOIN catalog.files f ON f.id = r.file_id AND f.is_deleted = false
            WHERE r.source_file_id = @sourceId
            ORDER BY f.name
            """,
            new { sourceId = sourceFileId.Value }, session.Transaction, cancellationToken: ct));
        return rows.Select(r => new EdlReferrer(new FileId(r.Id), r.Name)).ToList();
    }

    public async Task<bool> AnyReferencedAsync(IReadOnlyCollection<FileId> sourceFileIds, CancellationToken ct)
    {
        if (sourceFileIds.Count == 0) return false;
        var conn = await session.GetConnectionAsync(ct);
        return await conn.ExecuteScalarAsync<bool>(new CommandDefinition(
            """
            SELECT EXISTS (
                SELECT 1 FROM catalog.file_edl_references r
                JOIN catalog.files f ON f.id = r.file_id AND f.is_deleted = false
                WHERE r.source_file_id = ANY(@sourceIds))
            """,
            new { sourceIds = sourceFileIds.Select(s => s.Value).ToArray() },
            session.Transaction, cancellationToken: ct));
    }

    public async Task<bool> HasExternalReferencesToSubtreeAsync(FolderId subtreeRoot, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        return await conn.ExecuteScalarAsync<bool>(new CommandDefinition(
            """
            WITH RECURSIVE subtree AS (
                SELECT id FROM catalog.folders WHERE id = @root
                UNION ALL
                SELECT f.id FROM catalog.folders f JOIN subtree s ON f.parent_id = s.id)
            SELECT EXISTS (
                SELECT 1 FROM catalog.file_edl_references r
                JOIN catalog.files edl ON edl.id = r.file_id AND edl.is_deleted = false
                JOIN catalog.files src ON src.id = r.source_file_id AND src.is_deleted = false
                WHERE src.folder_id IN (SELECT id FROM subtree)
                  AND edl.folder_id NOT IN (SELECT id FROM subtree))
            """,
            new { root = subtreeRoot.Value }, session.Transaction, cancellationToken: ct));
    }

    public async Task CopyAsync(FileId source, FileId target, DateTimeOffset now, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        await conn.ExecuteAsync(new CommandDefinition(
            """
            INSERT INTO catalog.file_edl (file_id, document, updated_at)
            SELECT @target, document, @now FROM catalog.file_edl WHERE file_id = @source
            ON CONFLICT (file_id) DO NOTHING;
            INSERT INTO catalog.file_edl_references (file_id, source_file_id)
            SELECT @target, source_file_id FROM catalog.file_edl_references WHERE file_id = @source
            ON CONFLICT DO NOTHING;
            """,
            new { source = source.Value, target = target.Value, now = now.UtcDateTime },
            session.Transaction, cancellationToken: ct));
    }
}
