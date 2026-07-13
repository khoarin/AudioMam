using AudioMam.Application.Abstractions;
using AudioMam.Application.Editor;
using AudioMam.Application.Editor.SaveEdit;
using AudioMam.Domain;
using AudioMam.Domain.Editor;
using AudioMam.Domain.Editor.Ports;
using AudioMam.Domain.Editor.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;
using NSubstitute;
using Xunit;

namespace AudioMam.Tests.Application.Editor;

/// <summary>Sprint 15 T031 (feature 023) — saving an edit with a substituted repository: the
/// upsert-on-name rule (FR-012), the per-user cap, and document validation. Infrastructure-free.</summary>
public class SaveEditTests
{
    private readonly IEditRepository _repo = Substitute.For<IEditRepository>();
    private readonly IUnitOfWork _uow = Substitute.For<IUnitOfWork>();
    private readonly Guid _owner = Guid.NewGuid();

    private const string Document = "{\"version\":1,\"timeline\":{\"sampleRate\":48000},\"tracks\":[]}";

    private SaveEditHandler Handler() => new(_repo, _uow, TimeProvider.System);

    [Fact]
    public async Task Saving_a_new_name_creates_an_edit()
    {
        _repo.FindByNameAsync(Arg.Any<UserId>(), Arg.Any<string>(), Arg.Any<CancellationToken>())
            .Returns((Edit?)null);
        _repo.CountAsync(Arg.Any<UserId>(), Arg.Any<CancellationToken>()).Returns(0);

        var dto = await Handler().ExecuteAsync(new SaveEditCommand(_owner, "My edit", Document), default);

        dto.Name.Should().Be("My edit");
        await _repo.Received(1).AddAsync(Arg.Any<Edit>(), Arg.Any<CancellationToken>());
        await _uow.Received(1).SaveChangesAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Saving_an_existing_name_upserts_in_place()
    {
        var existing = Edit.Create(
            EditName.Create("My edit"), new UserId(_owner),
            EditDocument.Create("{\"version\":1,\"timeline\":{\"sampleRate\":44100},\"tracks\":[]}"),
            DateTimeOffset.UnixEpoch);
        _repo.FindByNameAsync(Arg.Any<UserId>(), "my edit", Arg.Any<CancellationToken>()).Returns(existing);

        await Handler().ExecuteAsync(new SaveEditCommand(_owner, "My edit", Document), default);

        existing.Document.Json.Should().Contain("48000"); // replaced in place
        await _repo.Received(1).UpdateAsync(existing, Arg.Any<CancellationToken>());
        await _repo.DidNotReceive().AddAsync(Arg.Any<Edit>(), Arg.Any<CancellationToken>());
        await _repo.DidNotReceive().CountAsync(Arg.Any<UserId>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Saving_a_new_name_at_the_cap_is_rejected()
    {
        _repo.FindByNameAsync(Arg.Any<UserId>(), Arg.Any<string>(), Arg.Any<CancellationToken>())
            .Returns((Edit?)null);
        _repo.CountAsync(Arg.Any<UserId>(), Arg.Any<CancellationToken>()).Returns(Edit.MaxPerUser);

        await FluentActions.Invoking(() =>
                Handler().ExecuteAsync(new SaveEditCommand(_owner, "One more", Document), default))
            .Should().ThrowAsync<EditLimitReachedException>();

        await _repo.DidNotReceive().AddAsync(Arg.Any<Edit>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Rejects_a_malformed_document()
        => await FluentActions.Invoking(() =>
                Handler().ExecuteAsync(new SaveEditCommand(_owner, "Bad", "{ not json"), default))
            .Should().ThrowAsync<DomainException>();
}
