using AudioMam.Application.Editor;
using AudioMam.Application.Editor.GetEdit;
using AudioMam.Application.Editor.ListEdits;
using AudioMam.Domain.Editor;
using AudioMam.Domain.Editor.Ports;
using AudioMam.Domain.Editor.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;
using NSubstitute;
using Xunit;

namespace AudioMam.Tests.Application.Editor;

/// <summary>Sprint 15 T032 (feature 023) — list and get edits with a substituted repository: owner
/// scoping, summary shape, and not-found on get.</summary>
public class ListGetEditTests
{
    private readonly IEditRepository _repo = Substitute.For<IEditRepository>();
    private readonly Guid _owner = Guid.NewGuid();

    private static Edit Sample(string name) => Edit.Create(
        EditName.Create(name), new UserId(Guid.NewGuid()),
        EditDocument.Create("{\"version\":1,\"timeline\":{\"sampleRate\":48000},\"tracks\":[]}"),
        DateTimeOffset.UnixEpoch);

    [Fact]
    public async Task List_returns_owner_scoped_summaries()
    {
        _repo.ListAsync(Arg.Is<UserId>(u => u.Value == _owner), Arg.Any<CancellationToken>())
            .Returns(new[] { Sample("A"), Sample("B") });

        var result = await new ListEditsHandler(_repo).ExecuteAsync(new ListEditsQuery(_owner), default);

        result.Should().HaveCount(2);
        result.Select(e => e.Name).Should().Contain(new[] { "A", "B" });
    }

    [Fact]
    public async Task Get_returns_the_full_document()
    {
        var edit = Sample("Edit");
        _repo.GetAsync(Arg.Any<UserId>(), Arg.Any<EditId>(), Arg.Any<CancellationToken>()).Returns(edit);

        var dto = await new GetEditHandler(_repo).ExecuteAsync(new GetEditQuery(_owner, edit.Id.Value), default);

        dto.Name.Should().Be("Edit");
        dto.Document.GetProperty("version").GetInt32().Should().Be(1);
    }

    [Fact]
    public async Task Get_throws_when_absent_or_foreign()
    {
        _repo.GetAsync(Arg.Any<UserId>(), Arg.Any<EditId>(), Arg.Any<CancellationToken>()).Returns((Edit?)null);

        await FluentActions.Invoking(() =>
                new GetEditHandler(_repo).ExecuteAsync(new GetEditQuery(_owner, Guid.NewGuid()), default))
            .Should().ThrowAsync<EditNotFoundException>();
    }
}
