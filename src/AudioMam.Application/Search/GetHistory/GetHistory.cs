using AudioMam.Application.Search.Mapping;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Search.Ports;

namespace AudioMam.Application.Search.GetHistory;

public sealed record GetHistoryQuery(Guid OwnerId);

/// <summary>
/// The caller's search history, bucketed into rolling windows at read time (Sprint 14, feature 022
/// FR-016): Today (calendar day), Last 7 days, Last 30 days — computed from an injected clock so bucket
/// boundaries are deterministic. Entries older than 30 days are excluded (they are also pruned on write).
/// </summary>
public sealed class GetHistoryHandler(ISearchHistoryRepository history, TimeProvider clock)
{
    public async Task<SearchHistoryResponseDto> ExecuteAsync(GetHistoryQuery query, CancellationToken ct)
    {
        var now = clock.GetUtcNow();
        var startOfToday = new DateTimeOffset(now.UtcDateTime.Date, TimeSpan.Zero);
        var sevenDaysAgo = now.AddDays(-7);
        var thirtyDaysAgo = now.AddDays(-30);

        var entries = await history.ListSinceAsync(new UserId(query.OwnerId), thirtyDaysAgo, ct);

        var today = new List<SearchHistoryEntryDto>();
        var last7 = new List<SearchHistoryEntryDto>();
        var last30 = new List<SearchHistoryEntryDto>();

        foreach (var entry in entries)
        {
            var dto = entry.ToDto();
            if (entry.ExecutedAt >= startOfToday)
                today.Add(dto);
            else if (entry.ExecutedAt >= sevenDaysAgo)
                last7.Add(dto);
            else
                last30.Add(dto);
        }

        return new SearchHistoryResponseDto(today, last7, last30);
    }
}
