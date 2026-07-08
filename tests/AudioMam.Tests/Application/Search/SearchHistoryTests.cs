using System.Security.Cryptography;
using System.Text;
using AudioMam.Application.Abstractions;
using AudioMam.Application.Search.ClearHistory;
using AudioMam.Application.Search.GetHistory;
using AudioMam.Application.Search.RecordSearch;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Search;
using AudioMam.Domain.Search.Ports;
using AudioMam.Domain.Search.ValueObjects;
using FluentAssertions;
using NSubstitute;
using Xunit;

namespace AudioMam.Tests.Application.Search;

/// <summary>
/// Sprint 14 T043 (feature 022) — search history with a substituted repository and an injected clock:
/// consecutive-dedupe and 30-day prune on record (FR-017), and the rolling Today / Last 7 days /
/// Last 30 days bucketing at read time (FR-016). Infrastructure-free (Principle VIII).
/// </summary>
public class SearchHistoryTests
{
    private sealed class FakeTimeProvider(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    private readonly ISearchHistoryRepository _repo = Substitute.For<ISearchHistoryRepository>();
    private readonly IUnitOfWork _uow = Substitute.For<IUnitOfWork>();
    private readonly Guid _owner = Guid.NewGuid();
    private static readonly DateTimeOffset Now = new(2026, 7, 8, 12, 0, 0, TimeSpan.Zero);

    private const string Definition = "{\"version\":1,\"query\":\"bao\"}";
    private static string KeyOf(string json) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(json)));

    private RecordSearchHandler Recorder() => new(_repo, _uow, new FakeTimeProvider(Now));

    [Fact]
    public async Task Recording_a_new_search_appends_and_prunes()
    {
        _repo.GetMostRecentAsync(Arg.Any<UserId>(), Arg.Any<CancellationToken>())
            .Returns((SearchHistoryEntry?)null);

        await Recorder().ExecuteAsync(new RecordSearchCommand(_owner, Definition), default);

        await _repo.Received(1).AddAsync(Arg.Any<SearchHistoryEntry>(), Arg.Any<CancellationToken>());
        await _repo.Received(1).PruneAsync(
            Arg.Any<UserId>(), Now.AddDays(-30), Arg.Any<CancellationToken>());
        await _uow.Received(1).SaveChangesAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task An_identical_consecutive_search_coalesces_instead_of_appending()
    {
        var recent = new SearchHistoryEntry(
            Guid.NewGuid(), new UserId(_owner), SearchDefinition.Create(Definition),
            KeyOf(Definition), Now.AddMinutes(-1));
        _repo.GetMostRecentAsync(Arg.Any<UserId>(), Arg.Any<CancellationToken>()).Returns(recent);

        await Recorder().ExecuteAsync(new RecordSearchCommand(_owner, Definition), default);

        await _repo.Received(1).TouchAsync(Arg.Any<UserId>(), recent.Id, Now, Arg.Any<CancellationToken>());
        await _repo.DidNotReceive().AddAsync(Arg.Any<SearchHistoryEntry>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task A_different_search_after_appends_a_new_entry()
    {
        var recent = new SearchHistoryEntry(
            Guid.NewGuid(), new UserId(_owner), SearchDefinition.Create("{\"version\":1,\"query\":\"lu\"}"),
            KeyOf("{\"version\":1,\"query\":\"lu\"}"), Now.AddMinutes(-1));
        _repo.GetMostRecentAsync(Arg.Any<UserId>(), Arg.Any<CancellationToken>()).Returns(recent);

        await Recorder().ExecuteAsync(new RecordSearchCommand(_owner, Definition), default);

        await _repo.Received(1).AddAsync(Arg.Any<SearchHistoryEntry>(), Arg.Any<CancellationToken>());
        await _repo.DidNotReceive().TouchAsync(
            Arg.Any<UserId>(), Arg.Any<Guid>(), Arg.Any<DateTimeOffset>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task History_is_bucketed_into_today_last_seven_and_last_thirty_days()
    {
        SearchHistoryEntry At(DateTimeOffset when) => new(
            Guid.NewGuid(), new UserId(_owner), SearchDefinition.Create(Definition), KeyOf(Definition), when);

        var todayEntry = At(Now.AddHours(-2));       // earlier today
        var weekEntry = At(Now.AddDays(-3));         // within 7 days, before today
        var monthEntry = At(Now.AddDays(-20));       // within 30 days, before 7
        _repo.ListSinceAsync(Arg.Any<UserId>(), Arg.Any<DateTimeOffset>(), Arg.Any<CancellationToken>())
            .Returns([todayEntry, weekEntry, monthEntry]);

        var response = await new GetHistoryHandler(_repo, new FakeTimeProvider(Now))
            .ExecuteAsync(new GetHistoryQuery(_owner), default);

        response.Today.Should().ContainSingle().Which.Id.Should().Be(todayEntry.Id);
        response.Last7Days.Should().ContainSingle().Which.Id.Should().Be(weekEntry.Id);
        response.Last30Days.Should().ContainSingle().Which.Id.Should().Be(monthEntry.Id);
    }

    [Fact]
    public async Task Clearing_history_delegates_to_the_repository_and_commits()
    {
        await new ClearHistoryHandler(_repo, _uow).ExecuteAsync(new ClearHistoryCommand(_owner), default);

        await _repo.Received(1).ClearAsync(Arg.Is<UserId>(u => u.Value == _owner), Arg.Any<CancellationToken>());
        await _uow.Received(1).SaveChangesAsync(Arg.Any<CancellationToken>());
    }
}
