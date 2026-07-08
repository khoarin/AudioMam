using System.Security.Cryptography;
using System.Text;
using AudioMam.Application.Abstractions;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Search;
using AudioMam.Domain.Search.Ports;
using AudioMam.Domain.Search.ValueObjects;

namespace AudioMam.Application.Search.RecordSearch;

public sealed record RecordSearchCommand(Guid OwnerId, string DefinitionJson);

/// <summary>
/// Record a committed search into the per-user history (Sprint 14, feature 022 FR-017). An identical
/// CONSECUTIVE search coalesces (its timestamp is refreshed) rather than inserting a duplicate; then
/// entries older than the 30-day retention are pruned. Called only on a committed search (Enter,
/// result activation, filter/profile apply) — never per keystroke (research §8).
/// </summary>
public sealed class RecordSearchHandler(ISearchHistoryRepository history, IUnitOfWork uow, TimeProvider clock)
{
    public const int RetentionDays = 30;

    public async Task ExecuteAsync(RecordSearchCommand cmd, CancellationToken ct)
    {
        var owner = new UserId(cmd.OwnerId);
        var definition = SearchDefinition.Create(cmd.DefinitionJson);
        var now = clock.GetUtcNow();
        var queryKey = ComputeQueryKey(definition.Json);

        var recent = await history.GetMostRecentAsync(owner, ct);
        if (recent is not null && recent.QueryKey == queryKey)
            await history.TouchAsync(owner, recent.Id, now, ct);       // coalesce consecutive (FR-017)
        else
            await history.AddAsync(new SearchHistoryEntry(Guid.NewGuid(), owner, definition, queryKey, now), ct);

        await history.PruneAsync(owner, now.AddDays(-RetentionDays), ct);
        await uow.SaveChangesAsync(ct);
    }

    /// <summary>A stable content hash of the definition so an identical search coalesces regardless of
    /// row identity.</summary>
    private static string ComputeQueryKey(string definitionJson) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(definitionJson)));
}
