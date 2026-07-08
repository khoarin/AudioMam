using AudioMam.Application.Abstractions;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Search.Ports;

namespace AudioMam.Application.Search.ClearHistory;

public sealed record ClearHistoryCommand(Guid OwnerId);

/// <summary>Clear the caller's search history (Sprint 14, feature 022 FR-017). Idempotent, owner-scoped.</summary>
public sealed class ClearHistoryHandler(ISearchHistoryRepository history, IUnitOfWork uow)
{
    public async Task ExecuteAsync(ClearHistoryCommand cmd, CancellationToken ct)
    {
        await history.ClearAsync(new UserId(cmd.OwnerId), ct);
        await uow.SaveChangesAsync(ct);
    }
}
