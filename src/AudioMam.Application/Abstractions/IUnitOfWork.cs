namespace AudioMam.Application.Abstractions;

/// <summary>
/// Transaction / unit-of-work boundary owned by the Application layer (§VI). The Dapper adapter
/// (Infrastructure) commits the connection's transaction; one aggregate is mutated per transaction.
/// </summary>
public interface IUnitOfWork
{
    Task SaveChangesAsync(CancellationToken ct);
}
