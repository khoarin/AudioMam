using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog;
using AudioMam.Application.Catalog.Search;
using AudioMam.Application.Catalog.SearchFiles;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;
using NSubstitute;
using Xunit;

namespace AudioMam.Tests.Application.Catalog;

/// <summary>
/// Sprint 13 T011 (feature 021), extended for Sprint 14 (feature 022) — SearchFiles orchestration with
/// substituted ports: the 3-char gate on real query text, punctuation-only empty, filters-only search,
/// the inverted-range short-circuit, browsable/readable scope composition, the SearchHit→DTO mapping,
/// and the top-25 + hasMore bound. Infrastructure-free (Principle VIII).
/// </summary>
public class SearchFilesTests
{
    private readonly IFolderRepository _folders = Substitute.For<IFolderRepository>();
    private readonly IFolderAccessEvaluator _access = Substitute.For<IFolderAccessEvaluator>();
    private readonly IFileSearchReader _search = Substitute.For<IFileSearchReader>();

    private readonly UserId _actor = UserId.New();
    private readonly Folder _readable;
    private readonly Folder _browseOnly;

    public SearchFilesTests()
    {
        _readable = Folder.CreateRoot(FolderName.Create("Thời sự"), _actor, isPersonal: false);
        _browseOnly = Folder.CreateRoot(FolderName.Create("Âm nhạc"), _actor, isPersonal: false);
        _folders.GetAllAsync(Arg.Any<CancellationToken>()).Returns([_readable, _browseOnly]);

        _access.GetEffectiveRightsAsync(_actor, _readable, Arg.Any<CancellationToken>())
            .Returns(new HashSet<AccessRight> { AccessRight.Browse, AccessRight.Read });
        _access.GetEffectiveRightsAsync(_actor, _browseOnly, Arg.Any<CancellationToken>())
            .Returns(new HashSet<AccessRight> { AccessRight.Browse });
    }

    private SearchFilesHandler Handler() => new(_folders, _access, _search);

    private void ReaderReturns(params SearchHit[] hits) =>
        _search.SearchAsync(
                Arg.Any<SearchQuery>(), Arg.Any<SearchFilters>(), Arg.Any<SearchSort>(),
                Arg.Any<IReadOnlySet<Guid>>(), Arg.Any<IReadOnlySet<Guid>>(),
                Arg.Any<int>(), Arg.Any<CancellationToken>())
            .Returns(hits);

    private Task AssertReaderNotCalled() =>
        _search.DidNotReceiveWithAnyArgs()
            .SearchAsync(default!, default!, default!, default!, default!, default, default);

    [Fact]
    public async Task A_query_below_the_minimum_length_is_rejected_and_never_reaches_the_reader()
    {
        var act = () => Handler().ExecuteAsync(new SearchFilesQuery("ab", _actor.Value), default);

        await act.Should().ThrowAsync<SearchQueryTooShortException>();
        await AssertReaderNotCalled();
    }

    [Fact]
    public async Task A_punctuation_only_query_returns_an_empty_result_without_searching()
    {
        var response = await Handler().ExecuteAsync(new SearchFilesQuery("...", _actor.Value), default);

        response.Results.Should().BeEmpty();
        response.HasMore.Should().BeFalse();
        await AssertReaderNotCalled();
    }

    [Fact]
    public async Task It_composes_browsable_and_readable_scope_and_maps_hits_to_results()
    {
        var hit = new SearchHit(
            Guid.NewGuid(), _readable.Id.Value, "Thời sự", "thu-am.wav", "Thu Âm", DetailPermitted: true);
        ReaderReturns(hit);

        var response = await Handler().ExecuteAsync(new SearchFilesQuery("thu am", _actor.Value), default);

        response.Results.Should().ContainSingle().Which.Should().BeEquivalentTo(new SearchResultDto(
            hit.FileId, _readable.Id.Value, "thu-am.wav", "Thu Âm", "Thời sự"));
        response.HasMore.Should().BeFalse();

        await _search.Received(1).SearchAsync(
            Arg.Is<SearchQuery>(q =>
                q.Groups.Count == 1
                && q.Groups[0].Required.Select(l => l.Text).SequenceEqual(new[] { "thu", "am" })),
            Arg.Any<SearchFilters>(), Arg.Any<SearchSort>(),
            Arg.Is<IReadOnlySet<Guid>>(b => b.Contains(_readable.Id.Value) && b.Contains(_browseOnly.Id.Value)),
            Arg.Is<IReadOnlySet<Guid>>(r => r.Contains(_readable.Id.Value) && !r.Contains(_browseOnly.Id.Value)),
            SearchFilesHandler.ResultLimit, Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task A_filters_only_search_with_no_query_text_still_runs()
    {
        var hit = new SearchHit(Guid.NewGuid(), _readable.Id.Value, "Thời sự", "f.wav", "T", true);
        ReaderReturns(hit);
        var filters = SearchFilters.Create(null, null, null, null, null, durationFromMs: 600_000, null);

        var response = await Handler().ExecuteAsync(
            new SearchFilesQuery(Query: null, _actor.Value, filters), default);

        response.Results.Should().ContainSingle();
        await _search.ReceivedWithAnyArgs(1).SearchAsync(default!, default!, default!, default!, default!, default, default);
    }

    [Fact]
    public async Task An_inverted_range_returns_empty_without_searching()
    {
        var filters = SearchFilters.Create(null, null, null, null, null,
            durationFromMs: 900_000, durationToMs: 600_000);

        var response = await Handler().ExecuteAsync(
            new SearchFilesQuery("thu am", _actor.Value, filters), default);

        response.Results.Should().BeEmpty();
        await AssertReaderNotCalled();
    }

    [Fact]
    public async Task It_reports_more_when_the_reader_returns_beyond_the_limit()
    {
        var overflow = Enumerable.Range(0, SearchFilesHandler.ResultLimit + 1)
            .Select(_ => new SearchHit(Guid.NewGuid(), _readable.Id.Value, "Thời sự", "f.wav", null, true))
            .ToArray();
        ReaderReturns(overflow);

        var response = await Handler().ExecuteAsync(new SearchFilesQuery("thu", _actor.Value), default);

        response.Results.Should().HaveCount(SearchFilesHandler.ResultLimit);
        response.HasMore.Should().BeTrue();
    }

    [Fact]
    public async Task It_returns_empty_when_the_actor_can_browse_no_folder()
    {
        _access.GetEffectiveRightsAsync(Arg.Any<UserId>(), Arg.Any<Folder>(), Arg.Any<CancellationToken>())
            .Returns(new HashSet<AccessRight>());

        var response = await Handler().ExecuteAsync(new SearchFilesQuery("thu", _actor.Value), default);

        response.Results.Should().BeEmpty();
        await AssertReaderNotCalled();
    }
}
