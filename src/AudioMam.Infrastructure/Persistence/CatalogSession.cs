using Microsoft.Extensions.Configuration;
using Npgsql;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>
/// Scoped per-request database session for the Catalog context: one lazily-opened Npgsql connection
/// and (for writes) one lazily-begun transaction, shared by the Dapper repository and the
/// <see cref="UnitOfWork"/> so a use case's writes commit atomically. The connection is opened on
/// first use, never at DI/startup, so the app boots without the database (integration tests that
/// don't touch Catalog still start).
/// </summary>
public sealed class CatalogSession : IAsyncDisposable
{
    private readonly string _connectionString;
    private NpgsqlConnection? _connection;
    private NpgsqlTransaction? _transaction;

    public CatalogSession(IConfiguration configuration)
    {
        _connectionString = configuration.GetConnectionString("Catalog")
            ?? throw new InvalidOperationException("ConnectionStrings:Catalog is not configured.");
    }

    public async Task<NpgsqlConnection> GetConnectionAsync(CancellationToken ct)
    {
        if (_connection is null)
        {
            _connection = new NpgsqlConnection(_connectionString);
            await _connection.OpenAsync(ct);
        }

        return _connection;
    }

    /// <summary>Current write transaction, if one has been begun this scope (null for read-only work).</summary>
    public NpgsqlTransaction? Transaction => _transaction;

    public async Task<NpgsqlTransaction> BeginTransactionAsync(CancellationToken ct)
    {
        var connection = await GetConnectionAsync(ct);
        _transaction ??= await connection.BeginTransactionAsync(ct);
        return _transaction;
    }

    public async Task CommitAsync(CancellationToken ct)
    {
        if (_transaction is null)
            return;

        await _transaction.CommitAsync(ct);
        await _transaction.DisposeAsync();
        _transaction = null;
    }

    public async ValueTask DisposeAsync()
    {
        if (_transaction is not null)
            await _transaction.DisposeAsync();
        if (_connection is not null)
            await _connection.DisposeAsync();
    }
}
