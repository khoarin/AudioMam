using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using Dapper;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>
/// Dapper adapter for the <see cref="IFileMediaRepository"/> port (Sprint 9). Writes join the
/// scoped <see cref="CatalogSession"/> transaction so the media row commits atomically with its
/// <c>FileEntry</c> insert (FR-012); reads are transaction-free.
/// </summary>
public sealed class FileMediaRepository(CatalogSession session) : IFileMediaRepository
{
    private sealed class MediaRow
    {
        public string Format { get; set; } = string.Empty;
        public long DurationMs { get; set; }
        public int SampleRateHz { get; set; }
        public short Channels { get; set; }
        public short? BitDepth { get; set; }
        public int? BitRateKbps { get; set; }
        public long SizeBytes { get; set; }
        public string SourceFileName { get; set; } = string.Empty;
    }

    public async Task AddAsync(FileId fileId, MediaInfo media, UserId importedBy, CancellationToken ct)
    {
        var tx = await session.BeginTransactionAsync(ct);
        await tx.Connection!.ExecuteAsync(new CommandDefinition(
            "INSERT INTO catalog.file_media " +
            "(file_id, format, duration_ms, sample_rate_hz, channels, bit_depth, bit_rate_kbps, " +
            " size_bytes, source_file_name, imported_by) " +
            "VALUES (@fileId, @format, @durationMs, @sampleRateHz, @channels, @bitDepth, @bitRateKbps, " +
            " @sizeBytes, @sourceFileName, @importedBy)",
            new
            {
                fileId = fileId.Value,
                format = media.Format.Wire,
                durationMs = media.DurationMs,
                sampleRateHz = media.SampleRateHz,
                channels = media.Channels,
                bitDepth = media.BitDepth,
                bitRateKbps = media.BitRateKbps,
                sizeBytes = media.SizeBytes,
                sourceFileName = media.SourceFileName,
                importedBy = importedBy.Value,
            },
            tx, cancellationToken: ct));
    }

    public async Task<MediaInfo?> GetAsync(FileId fileId, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var row = await conn.QuerySingleOrDefaultAsync<MediaRow>(new CommandDefinition(
            "SELECT format AS Format, duration_ms AS DurationMs, sample_rate_hz AS SampleRateHz, " +
            "channels AS Channels, bit_depth AS BitDepth, bit_rate_kbps AS BitRateKbps, " +
            "size_bytes AS SizeBytes, source_file_name AS SourceFileName " +
            "FROM catalog.file_media WHERE file_id = @fileId",
            new { fileId = fileId.Value }, session.Transaction, cancellationToken: ct));
        return row is null
            ? null
            : MediaInfo.Create(MediaFormat.FromWire(row.Format), row.DurationMs, row.SampleRateHz,
                row.Channels, row.BitDepth, row.BitRateKbps, row.SizeBytes, row.SourceFileName);
    }
}
