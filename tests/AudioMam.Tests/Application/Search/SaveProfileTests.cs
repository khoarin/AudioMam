using AudioMam.Application.Abstractions;
using AudioMam.Application.Search;
using AudioMam.Application.Search.SaveProfile;
using AudioMam.Domain;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Search;
using AudioMam.Domain.Search.Ports;
using AudioMam.Domain.Search.ValueObjects;
using FluentAssertions;
using NSubstitute;
using Xunit;

namespace AudioMam.Tests.Application.Search;

/// <summary>
/// Sprint 14 T034 (feature 022) — saving a profile with a substituted repository: the upsert-on-name
/// rule (FR-013), the per-user cap (FR-015), and definition validation. Infrastructure-free (Principle VIII).
/// </summary>
public class SaveProfileTests
{
    private readonly ISearchProfileRepository _repo = Substitute.For<ISearchProfileRepository>();
    private readonly IUnitOfWork _uow = Substitute.For<IUnitOfWork>();
    private readonly Guid _owner = Guid.NewGuid();

    private const string Definition = "{\"version\":1,\"query\":\"bao\"}";

    private SaveProfileHandler Handler() => new(_repo, _uow, TimeProvider.System);

    [Fact]
    public async Task Saving_a_new_name_creates_a_profile()
    {
        _repo.FindByNameAsync(Arg.Any<UserId>(), Arg.Any<string>(), Arg.Any<CancellationToken>())
            .Returns((SearchProfile?)null);
        _repo.CountAsync(Arg.Any<UserId>(), Arg.Any<CancellationToken>()).Returns(0);

        var dto = await Handler().ExecuteAsync(new SaveProfileCommand(_owner, "My search", Definition), default);

        dto.Name.Should().Be("My search");
        await _repo.Received(1).AddAsync(Arg.Any<SearchProfile>(), Arg.Any<CancellationToken>());
        await _uow.Received(1).SaveChangesAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Saving_an_existing_name_upserts_in_place()
    {
        var existing = SearchProfile.Create(
            ProfileName.Create("My search"), new UserId(_owner),
            SearchDefinition.Create("{\"old\":true}"), DateTimeOffset.UnixEpoch);
        _repo.FindByNameAsync(Arg.Any<UserId>(), "my search", Arg.Any<CancellationToken>()).Returns(existing);

        await Handler().ExecuteAsync(new SaveProfileCommand(_owner, "My search", Definition), default);

        existing.Definition.Json.Should().Contain("bao"); // replaced in place
        await _repo.Received(1).UpdateAsync(existing, Arg.Any<CancellationToken>());
        await _repo.DidNotReceive().AddAsync(Arg.Any<SearchProfile>(), Arg.Any<CancellationToken>());
        await _repo.DidNotReceive().CountAsync(Arg.Any<UserId>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Saving_a_new_name_at_the_cap_is_rejected()
    {
        _repo.FindByNameAsync(Arg.Any<UserId>(), Arg.Any<string>(), Arg.Any<CancellationToken>())
            .Returns((SearchProfile?)null);
        _repo.CountAsync(Arg.Any<UserId>(), Arg.Any<CancellationToken>()).Returns(SearchProfile.MaxPerUser);

        var act = () => Handler().ExecuteAsync(new SaveProfileCommand(_owner, "New", Definition), default);

        await act.Should().ThrowAsync<ProfileLimitReachedException>();
        await _repo.DidNotReceive().AddAsync(Arg.Any<SearchProfile>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task A_malformed_definition_is_rejected()
    {
        var act = () => Handler().ExecuteAsync(new SaveProfileCommand(_owner, "X", "not json"), default);

        await act.Should().ThrowAsync<DomainException>();
    }

    [Fact]
    public async Task A_blank_name_is_rejected()
    {
        var act = () => Handler().ExecuteAsync(new SaveProfileCommand(_owner, "   ", Definition), default);

        await act.Should().ThrowAsync<DomainException>();
    }
}
