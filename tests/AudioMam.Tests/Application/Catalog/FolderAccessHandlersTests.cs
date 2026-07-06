using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog;
using AudioMam.Application.Catalog.FolderAccess;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;
using NSubstitute;
using Xunit;

namespace AudioMam.Tests.Application.Catalog;

/// <summary>US3 grant management: owner-only mutation, atomic replace, validation (FR-011,
/// clarification 1).</summary>
public class FolderAccessHandlersTests
{
    private readonly IFolderRepository _folders = Substitute.For<IFolderRepository>();
    private readonly IReferenceDataReader _references = Substitute.For<IReferenceDataReader>();
    private readonly IFolderAccessReader _reader = Substitute.For<IFolderAccessReader>();
    private readonly IFolderAccessWriter _writer = Substitute.For<IFolderAccessWriter>();
    private readonly IFolderAccessEvaluator _evaluator = Substitute.For<IFolderAccessEvaluator>();
    private readonly IUnitOfWork _uow = Substitute.For<IUnitOfWork>();

    private readonly UserId _owner = UserId.New();
    private readonly Folder _folder;

    public FolderAccessHandlersTests()
    {
        _folder = Folder.CreateRoot(FolderName.Create("Newsroom"), _owner, isPersonal: false);
        _folders.GetAsync(_folder.Id, Arg.Any<CancellationToken>()).Returns(_folder);
        _references.GroupExistsAsync(Arg.Any<GroupId>(), Arg.Any<CancellationToken>()).Returns(true);
        _evaluator.GetEffectiveRightsAsync(Arg.Any<UserId>(), Arg.Any<Folder>(), Arg.Any<CancellationToken>())
            .Returns(FolderAccessPolicy.FullRights);
    }

    private SetFolderAccessHandler SetHandler() => new(_folders, _references, _writer, _uow);

    [Fact]
    public async Task Owner_replaces_the_grant_set_atomically()
    {
        var group = Guid.NewGuid();
        var cmd = new SetFolderAccessCommand(_folder.Id.Value, _owner.Value,
            [new AccessGrantDto(group, ["browse", "read"])]);

        await SetHandler().ExecuteAsync(cmd, CancellationToken.None);

        await _writer.Received(1).ReplaceAsync(_folder.Id,
            Arg.Is<IReadOnlyCollection<AccessGrant>>(g =>
                g.Count == 1 && g.Single().Group.Value == group && g.Single().Rights.Count == 2),
            Arg.Any<CancellationToken>());
        await _uow.Received(1).SaveChangesAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Non_owner_mutation_is_denied()
    {
        var cmd = new SetFolderAccessCommand(_folder.Id.Value, Guid.NewGuid(),
            [new AccessGrantDto(Guid.NewGuid(), ["browse"])]);

        await FluentActions.Awaiting(() => SetHandler().ExecuteAsync(cmd, CancellationToken.None))
            .Should().ThrowAsync<AccessDeniedException>();
        await _writer.DidNotReceiveWithAnyArgs().ReplaceAsync(default, null!, default);
    }

    [Fact]
    public async Task Unknown_group_in_a_grant_is_rejected()
    {
        var unknown = Guid.NewGuid();
        _references.GroupExistsAsync(new GroupId(unknown), Arg.Any<CancellationToken>()).Returns(false);
        var cmd = new SetFolderAccessCommand(_folder.Id.Value, _owner.Value,
            [new AccessGrantDto(unknown, ["browse"])]);

        await FluentActions.Awaiting(() => SetHandler().ExecuteAsync(cmd, CancellationToken.None))
            .Should().ThrowAsync<UnknownReferenceException>();
    }

    [Theory]
    [InlineData("")]      // empty rights set
    [InlineData("fly")]   // unrecognized right
    public async Task Empty_or_unrecognized_rights_are_invalid(string right)
    {
        string[] rights = right.Length == 0 ? [] : [right];
        var cmd = new SetFolderAccessCommand(_folder.Id.Value, _owner.Value,
            [new AccessGrantDto(Guid.NewGuid(), rights)]);

        await FluentActions.Awaiting(() => SetHandler().ExecuteAsync(cmd, CancellationToken.None))
            .Should().ThrowAsync<AudioMam.Domain.DomainException>();
    }

    [Fact]
    public async Task Get_returns_the_folders_explicit_grants()
    {
        var grant = AccessGrant.Create(GroupId.New(), [AccessRight.Browse, AccessRight.Read]);
        _reader.GetGrantsAsync(_folder.Id, Arg.Any<CancellationToken>()).Returns([grant]);

        var dto = await new GetFolderAccessHandler(_folders, _reader, _evaluator)
            .ExecuteAsync(new GetFolderAccessQuery(_folder.Id.Value, _owner.Value), CancellationToken.None);

        var g = dto.Grants.Should().ContainSingle().Subject;
        g.GroupId.Should().Be(grant.Group.Value);
        g.Rights.Should().BeEquivalentTo("browse", "read");
    }

    [Fact]
    public async Task Get_without_browse_is_hidden_as_not_found()
    {
        _evaluator.GetEffectiveRightsAsync(Arg.Any<UserId>(), Arg.Any<Folder>(), Arg.Any<CancellationToken>())
            .Returns(new HashSet<AccessRight>());

        await FluentActions.Awaiting(() => new GetFolderAccessHandler(_folders, _reader, _evaluator)
                .ExecuteAsync(new GetFolderAccessQuery(_folder.Id.Value, Guid.NewGuid()), CancellationToken.None))
            .Should().ThrowAsync<FolderNotFoundException>();
    }
}
