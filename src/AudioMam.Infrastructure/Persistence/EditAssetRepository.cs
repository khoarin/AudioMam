using AudioMam.Domain.Editor;
using AudioMam.Domain.Editor.Ports;
using AudioMam.Domain.Editor.ValueObjects;
using AudioMam.Domain.Identity;
using Dapper;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>
/// Dapper adapter for the <see cref="IEditAssetRepository"/> port (Sprint 22, feature 032, US2).
/// Raw SQL stays in Infrastructure; the Domain remains persistence-ignorant. Rides the shared
/// <see cref="CatalogSession"/>/unit of work. Owner-scoped reads — a foreign asset id resolves to
/// null (private to the editing user, like saved edits).
/// </summary>
public sealed class EditAssetRepository(CatalogSession session) : IEditAssetRepository
{
    private sealed class AssetRow
    {
        public Guid Id { get; set; }
        public Guid OwnerId { get; set; }
        public string Format { get; set; } = string.Empty;
        public long DurationMs { get; set; }
        public int SampleRateHz { get; set; }
        public int Channels { get; set; }
        public int? BitDepth { get; set; }
        public long SizeBytes { get; set; }
        public DateTime CreatedAt { get; set; }
    }

    private static EditAsset Map(AssetRow r) => EditAsset.Reconstitute(
        new EditAssetId(r.Id), new UserId(r.OwnerId), r.Format, r.DurationMs, r.SampleRateHz,
        r.Channels, r.BitDepth, r.SizeBytes, new DateTimeOffset(DateTime.SpecifyKind(r.CreatedAt, DateTimeKind.Utc)));

    private const string SelectColumns =
        "id AS Id, owner_id AS OwnerId, format AS Format, duration_ms AS DurationMs, " +
        "sample_rate_hz AS SampleRateHz, channels AS Channels, bit_depth AS BitDepth, " +
        "size_bytes AS SizeBytes, created_at AS CreatedAt";

    public async Task AddAsync(EditAsset asset, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        await conn.ExecuteAsync(new CommandDefinition(
            """
            INSERT INTO editor.edit_assets
                (id, owner_id, format, duration_ms, sample_rate_hz, channels, bit_depth, size_bytes, created_at)
            VALUES (@Id, @OwnerId, @Format, @DurationMs, @SampleRateHz, @Channels, @BitDepth, @SizeBytes, @CreatedAt)
            """,
            new
            {
                Id = asset.Id.Value,
                OwnerId = asset.OwnerId.Value,
                asset.Format,
                asset.DurationMs,
                asset.SampleRateHz,
                asset.Channels,
                asset.BitDepth,
                asset.SizeBytes,
                CreatedAt = asset.CreatedAt.UtcDateTime,
            },
            session.Transaction, cancellationToken: ct));
    }

    public async Task<EditAsset?> GetAsync(EditAssetId id, UserId owner, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var row = await conn.QuerySingleOrDefaultAsync<AssetRow>(new CommandDefinition(
            $"SELECT {SelectColumns} FROM editor.edit_assets WHERE id = @id AND owner_id = @owner",
            new { id = id.Value, owner = owner.Value }, session.Transaction, cancellationToken: ct));
        return row is null ? null : Map(row);
    }
}
