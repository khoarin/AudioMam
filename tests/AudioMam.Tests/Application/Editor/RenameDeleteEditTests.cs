using AudioMam.Application.Abstractions;
using AudioMam.Application.Editor;
using AudioMam.Application.Editor.DeleteEdit;
using AudioMam.Application.Editor.RenameEdit;
using AudioMam.Domain.Editor;
using AudioMam.Domain.Editor.Ports;
using AudioMam.Domain.Editor.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;
using NSubstitute;
using Xunit;

namespace AudioMam.Tests.Application.Editor;

/// <summary>Sprint 15 T033 (feature 023) — rename (with conflict detection) and idempotent delete.</summary>
public class RenameDeleteEditTests
{
    private readonly IEditRepository _repo = Substitute.For<IEditRepository>();
    private readonly IUnitOfWork _uow = Substitute.For<IUnitOfWork>();
    private readonly Guid _owner = Guid.NewGuid();

    private Edit Existing() => Edit.Create(
        EditName.Create("Old"), new UserId(_owner),
        EditDocument.Create("{\"version\":1,\"timeline\":{\"sampleRate\":48000},\"tracks\":[]}"),
        DateTimeOffset.UnixEpoch);

    private RenameEditHandler Rename() => new(_repo, _uow, TimeProvider.System);

    [Fact]
    public async Task Rename_updates_the_name()
    {
        var edit = Existing();
        _repo.GetAsync(Arg.Any<UserId>(), Arg.Any<EditId>(), Arg.Any<CancellationToken>()).Returns(edit);
        _repo.ExistsWithNameAsync(Arg.Any<UserId>(), Arg.Any<string>(), Arg.Any<EditId>(), Arg.Any<CancellationToken>())
            .Returns(false);

        var dto = await Rename().ExecuteAsync(new RenameEditCommand(_owner, edit.Id.Value, "New"), default);

        dto.Name.Should().Be("New");
        await _repo.Received(1).UpdateAsync(edit, Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Rename_onto_an_existing_name_conflicts()
    {
        var edit = Existing();
        _repo.GetAsync(Arg.Any<UserId>(), Arg.Any<EditId>(), Arg.Any<CancellationToken>()).Returns(edit);
        _repo.ExistsWithNameAsync(Arg.Any<UserId>(), Arg.Any<string>(), Arg.Any<EditId>(), Arg.Any<CancellationToken>())
            .Returns(true);

        await FluentActions.Invoking(() =>
                Rename().ExecuteAsync(new RenameEditCommand(_owner, edit.Id.Value, "Taken"), default))
            .Should().ThrowAsync<DuplicateEditNameException>();
    }

    [Fact]
    public async Task Rename_missing_edit_is_not_found()
    {
        _repo.GetAsync(Arg.Any<UserId>(), Arg.Any<EditId>(), Arg.Any<CancellationToken>()).Returns((Edit?)null);

        await FluentActions.Invoking(() =>
                Rename().ExecuteAsync(new RenameEditCommand(_owner, Guid.NewGuid(), "New"), default))
            .Should().ThrowAsync<EditNotFoundException>();
    }

    [Fact]
    public async Task Delete_is_owner_scoped_and_saves()
    {
        await new DeleteEditHandler(_repo, _uow)
            .ExecuteAsync(new DeleteEditCommand(_owner, Guid.NewGuid()), default);

        await _repo.Received(1).DeleteAsync(
            Arg.Is<UserId>(u => u.Value == _owner), Arg.Any<EditId>(), Arg.Any<CancellationToken>());
        await _uow.Received(1).SaveChangesAsync(Arg.Any<CancellationToken>());
    }
}
