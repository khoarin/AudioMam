using AudioMam.Domain.Identity;
using AudioMam.Domain.Shell;
using AudioMam.Domain.Shell.ValueObjects;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Domain.Shell;

public class WorkspaceTests
{
    private static readonly UserId Owner = new(Guid.NewGuid());
    private static readonly DateTimeOffset T0 = new(2026, 7, 5, 12, 0, 0, TimeSpan.Zero);
    private static readonly DateTimeOffset T1 = T0.AddMinutes(5);

    private static WorkspaceSnapshot Snapshot(string marker = "a") =>
        WorkspaceSnapshot.Create(
            "{\"version\":1,\"layout\":{\"marker\":\"" + marker + "\"},\"toolbar\":{\"shown\":[],\"iconOverrides\":{}}}");

    private static Workspace NewWorkspace(string name = "Mix") =>
        Workspace.Create(WorkspaceName.Create(name), Owner, Snapshot(), T0);

    [Fact]
    public void Create_assigns_identity_owner_and_timestamps()
    {
        var workspace = NewWorkspace();

        workspace.Id.Value.Should().NotBeEmpty();
        workspace.OwnerId.Should().Be(Owner);
        workspace.Name.Value.Should().Be("Mix");
        workspace.IsDefault.Should().BeFalse();
        workspace.CreatedAt.Should().Be(T0);
        workspace.UpdatedAt.Should().Be(T0);
    }

    [Fact]
    public void Rename_changes_name_and_bumps_updatedAt()
    {
        var workspace = NewWorkspace();

        workspace.Rename(WorkspaceName.Create("Broadcast"), T1);

        workspace.Name.Value.Should().Be("Broadcast");
        workspace.UpdatedAt.Should().Be(T1);
        workspace.CreatedAt.Should().Be(T0); // creation timestamp is immutable
    }

    [Fact]
    public void ReplaceSnapshot_swaps_the_envelope_and_bumps_updatedAt()
    {
        var workspace = NewWorkspace();
        var replacement = Snapshot(marker: "b");

        workspace.ReplaceSnapshot(replacement, T1);

        workspace.Snapshot.Should().Be(replacement);
        workspace.UpdatedAt.Should().Be(T1);
    }

    [Fact]
    public void MarkDefault_and_ClearDefault_toggle_the_marker_without_touching_updatedAt()
    {
        var workspace = NewWorkspace();

        workspace.MarkDefault();
        workspace.IsDefault.Should().BeTrue();

        workspace.ClearDefault();
        workspace.IsDefault.Should().BeFalse();

        workspace.UpdatedAt.Should().Be(T0); // the default marker is metadata, not content
    }

    [Fact]
    public void Reconstitute_rebuilds_persisted_state_verbatim()
    {
        var id = WorkspaceId.New();
        var snapshot = Snapshot();

        var workspace = Workspace.Reconstitute(
            id, WorkspaceName.Create("Phát sóng"), Owner, snapshot, isDefault: true, T0, T1);

        workspace.Id.Should().Be(id);
        workspace.Name.Value.Should().Be("Phát sóng");
        workspace.Snapshot.Should().Be(snapshot);
        workspace.IsDefault.Should().BeTrue();
        workspace.CreatedAt.Should().Be(T0);
        workspace.UpdatedAt.Should().Be(T1);
    }
}
