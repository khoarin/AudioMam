using AudioMam.Application.Abstractions;
using AudioMam.Application.Search.GetViewPreference;
using AudioMam.Application.Search.SetViewPreference;
using AudioMam.Domain;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Search;
using AudioMam.Domain.Search.Ports;
using FluentAssertions;
using NSubstitute;
using Xunit;

namespace AudioMam.Tests.Application.Search;

/// <summary>
/// Sprint 14 T023 (feature 022) — the standing result-view preference use cases with a substituted
/// repository: the default fallback when nothing is stored, round-tripping a stored view, persistence
/// via the unit of work, and validation of the column/sort sets (FR-012). Infrastructure-free.
/// </summary>
public class ViewPreferenceTests
{
    private readonly IResultViewPreferenceRepository _repo = Substitute.For<IResultViewPreferenceRepository>();
    private readonly IUnitOfWork _uow = Substitute.For<IUnitOfWork>();
    private readonly Guid _owner = Guid.NewGuid();

    [Fact]
    public async Task Get_returns_the_fixed_default_when_nothing_is_stored()
    {
        _repo.GetAsync(Arg.Any<UserId>(), Arg.Any<CancellationToken>()).Returns((ResultViewPreference?)null);

        var dto = await new GetViewPreferenceHandler(_repo).ExecuteAsync(new GetViewPreferenceQuery(_owner), default);

        dto.Columns.Should().Equal("name", "title", "folder");
        dto.Sort.Field.Should().Be("relevance");
        dto.Sort.Direction.Should().Be("asc");
    }

    [Fact]
    public async Task Get_returns_the_stored_preference()
    {
        _repo.GetAsync(Arg.Any<UserId>(), Arg.Any<CancellationToken>())
            .Returns(new ResultViewPreference(["duration", "name"], "duration", "desc"));

        var dto = await new GetViewPreferenceHandler(_repo).ExecuteAsync(new GetViewPreferenceQuery(_owner), default);

        dto.Columns.Should().Equal("duration", "name");
        dto.Sort.Should().BeEquivalentTo(new { Field = "duration", Direction = "desc" });
    }

    [Fact]
    public async Task Set_persists_the_preference_and_commits()
    {
        await new SetViewPreferenceHandler(_repo, _uow).ExecuteAsync(
            new SetViewPreferenceCommand(_owner, ["name", "duration"], "duration", "desc"), default);

        await _repo.Received(1).SetAsync(
            Arg.Is<UserId>(u => u.Value == _owner),
            Arg.Is<ResultViewPreference>(p =>
                p.Columns.SequenceEqual(new[] { "name", "duration" })
                && p.SortField == "duration" && p.SortDirection == "desc"),
            Arg.Any<CancellationToken>());
        await _uow.Received(1).SaveChangesAsync(Arg.Any<CancellationToken>());
    }

    [Theory]
    [InlineData("bogus", "relevance", "asc")]   // unknown column
    [InlineData("name", "bogus", "asc")]        // unknown sort field
    [InlineData("name", "relevance", "sideways")] // unknown direction
    public async Task Set_rejects_an_unknown_view(string column, string sortField, string direction)
    {
        var act = () => new SetViewPreferenceHandler(_repo, _uow).ExecuteAsync(
            new SetViewPreferenceCommand(_owner, [column], sortField, direction), default);

        await act.Should().ThrowAsync<DomainException>();
        await _repo.DidNotReceiveWithAnyArgs().SetAsync(default!, default!, default);
    }

    [Fact]
    public async Task Set_rejects_an_empty_column_list()
    {
        var act = () => new SetViewPreferenceHandler(_repo, _uow).ExecuteAsync(
            new SetViewPreferenceCommand(_owner, [], "relevance", "asc"), default);

        await act.Should().ThrowAsync<DomainException>();
    }
}
