using AudioMam.Application.Abstractions;
using AudioMam.Application.Shell;
using AudioMam.Application.Shell.CreateWorkspace;
using AudioMam.Application.Shell.GetWorkspace;
using AudioMam.Application.Shell.ListWorkspaces;
using AudioMam.Application.Shell.UpdateWorkspace;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Shell;
using AudioMam.Domain.Shell.Ports;
using AudioMam.Domain.Shell.ValueObjects;
using FluentAssertions;
using NSubstitute;
using Xunit;

namespace AudioMam.Tests.Application.Shell;

public class WorkspaceHandlersTests
{
    private const string SnapshotJson =
        "{\"version\":1,\"layout\":{},\"toolbar\":{\"shown\":[],\"iconOverrides\":{}}}";

    private static readonly DateTimeOffset Now = new(2026, 7, 5, 12, 0, 0, TimeSpan.Zero);

    private readonly IWorkspaceRepository _workspaces = Substitute.For<IWorkspaceRepository>();
    private readonly IUnitOfWork _uow = Substitute.For<IUnitOfWork>();
    private readonly TimeProvider _clock = new FixedTimeProvider(Now);

    private sealed class FixedTimeProvider(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    private static Workspace ExistingWorkspace(Guid ownerId, string name = "Mix") =>
        Workspace.Create(
            WorkspaceName.Create(name), new UserId(ownerId), WorkspaceSnapshot.Create(SnapshotJson), Now);

    // --- CreateWorkspace ---

    [Fact]
    public async Task Create_persists_and_commits()
    {
        _workspaces.ExistsWithNameAsync(Arg.Any<UserId>(), Arg.Any<string>(), null, Arg.Any<CancellationToken>())
            .Returns(false);
        var sut = new CreateWorkspaceHandler(_workspaces, _uow, _clock);

        var dto = await sut.ExecuteAsync(
            new CreateWorkspaceCommand(Guid.NewGuid(), "Mix", SnapshotJson), CancellationToken.None);

        dto.Name.Should().Be("Mix");
        dto.IsDefault.Should().BeFalse();
        await _workspaces.Received(1).AddAsync(Arg.Any<Workspace>(), Arg.Any<CancellationToken>());
        await _uow.Received(1).SaveChangesAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Create_with_duplicate_name_is_rejected_and_not_committed()
    {
        _workspaces.ExistsWithNameAsync(Arg.Any<UserId>(), Arg.Any<string>(), null, Arg.Any<CancellationToken>())
            .Returns(true);
        var sut = new CreateWorkspaceHandler(_workspaces, _uow, _clock);

        var act = () => sut.ExecuteAsync(
            new CreateWorkspaceCommand(Guid.NewGuid(), "Mix", SnapshotJson), CancellationToken.None);

        await act.Should().ThrowAsync<DuplicateWorkspaceNameException>();
        await _uow.DidNotReceive().SaveChangesAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Create_beyond_the_per_user_cap_is_rejected()
    {
        _workspaces.CountAsync(Arg.Any<UserId>(), Arg.Any<CancellationToken>())
            .Returns(Workspace.MaxPerUser);
        var sut = new CreateWorkspaceHandler(_workspaces, _uow, _clock);

        var act = () => sut.ExecuteAsync(
            new CreateWorkspaceCommand(Guid.NewGuid(), "One more", SnapshotJson), CancellationToken.None);

        await act.Should().ThrowAsync<WorkspaceLimitReachedException>();
        await _workspaces.DidNotReceive().AddAsync(Arg.Any<Workspace>(), Arg.Any<CancellationToken>());
    }

    // --- ListWorkspaces ---

    [Fact]
    public async Task List_maps_summaries_for_the_owner()
    {
        var ownerId = Guid.NewGuid();
        _workspaces.ListAsync(new UserId(ownerId), Arg.Any<CancellationToken>())
            .Returns([ExistingWorkspace(ownerId, "Edit"), ExistingWorkspace(ownerId, "Mix")]);
        var sut = new ListWorkspacesHandler(_workspaces);

        var list = await sut.ExecuteAsync(new ListWorkspacesQuery(ownerId), CancellationToken.None);

        list.Select(w => w.Name).Should().ContainInOrder("Edit", "Mix");
    }

    // --- GetWorkspace ---

    [Fact]
    public async Task Get_returns_the_full_dto_with_snapshot()
    {
        var ownerId = Guid.NewGuid();
        var workspace = ExistingWorkspace(ownerId);
        _workspaces.GetAsync(new UserId(ownerId), workspace.Id, Arg.Any<CancellationToken>())
            .Returns(workspace);
        var sut = new GetWorkspaceHandler(_workspaces);

        var dto = await sut.ExecuteAsync(
            new GetWorkspaceQuery(ownerId, workspace.Id.Value), CancellationToken.None);

        dto.Name.Should().Be("Mix");
        dto.Snapshot.GetProperty("version").GetInt32().Should().Be(1);
    }

    [Fact]
    public async Task Get_unknown_workspace_throws_not_found()
    {
        _workspaces.GetAsync(Arg.Any<UserId>(), Arg.Any<WorkspaceId>(), Arg.Any<CancellationToken>())
            .Returns((Workspace?)null);
        var sut = new GetWorkspaceHandler(_workspaces);

        var act = () => sut.ExecuteAsync(
            new GetWorkspaceQuery(Guid.NewGuid(), Guid.NewGuid()), CancellationToken.None);

        await act.Should().ThrowAsync<WorkspaceNotFoundException>();
    }

    // --- UpdateWorkspace ---

    [Fact]
    public async Task Update_replaces_snapshot_and_renames_then_commits()
    {
        var ownerId = Guid.NewGuid();
        var workspace = ExistingWorkspace(ownerId);
        _workspaces.GetAsync(new UserId(ownerId), workspace.Id, Arg.Any<CancellationToken>())
            .Returns(workspace);
        _workspaces.ExistsWithNameAsync(
                Arg.Any<UserId>(), Arg.Any<string>(), workspace.Id, Arg.Any<CancellationToken>())
            .Returns(false);
        var sut = new UpdateWorkspaceHandler(_workspaces, _uow, _clock);

        var dto = await sut.ExecuteAsync(
            new UpdateWorkspaceCommand(ownerId, workspace.Id.Value, "Broadcast", SnapshotJson),
            CancellationToken.None);

        dto.Name.Should().Be("Broadcast");
        await _workspaces.Received(1).UpdateAsync(workspace, Arg.Any<CancellationToken>());
        await _uow.Received(1).SaveChangesAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Update_with_neither_name_nor_snapshot_is_rejected()
    {
        var sut = new UpdateWorkspaceHandler(_workspaces, _uow, _clock);

        var act = () => sut.ExecuteAsync(
            new UpdateWorkspaceCommand(Guid.NewGuid(), Guid.NewGuid(), Name: null, SnapshotJson: null),
            CancellationToken.None);

        await act.Should().ThrowAsync<InvalidWorkspaceUpdateException>();
    }

    [Fact]
    public async Task Update_rename_to_an_existing_name_is_rejected()
    {
        var ownerId = Guid.NewGuid();
        var workspace = ExistingWorkspace(ownerId);
        _workspaces.GetAsync(new UserId(ownerId), workspace.Id, Arg.Any<CancellationToken>())
            .Returns(workspace);
        _workspaces.ExistsWithNameAsync(
                Arg.Any<UserId>(), Arg.Any<string>(), workspace.Id, Arg.Any<CancellationToken>())
            .Returns(true);
        var sut = new UpdateWorkspaceHandler(_workspaces, _uow, _clock);

        var act = () => sut.ExecuteAsync(
            new UpdateWorkspaceCommand(ownerId, workspace.Id.Value, "Edit", SnapshotJson: null),
            CancellationToken.None);

        await act.Should().ThrowAsync<DuplicateWorkspaceNameException>();
        await _uow.DidNotReceive().SaveChangesAsync(Arg.Any<CancellationToken>());
    }
}
