using AudioMam.Application.Abstractions;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>Commits the scoped <see cref="CatalogSession"/> transaction — the Application use case's
/// unit-of-work boundary. A no-op when the use case performed only reads (no transaction begun).</summary>
public sealed class UnitOfWork(CatalogSession session) : IUnitOfWork
{
    public Task SaveChangesAsync(CancellationToken ct) => session.CommitAsync(ct);
}
