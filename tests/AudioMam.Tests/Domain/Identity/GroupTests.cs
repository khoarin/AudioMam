using AudioMam.Domain;
using AudioMam.Domain.Identity;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Domain.Identity;

/// <summary>Group aggregate — name validity and idempotent membership (FR-007).</summary>
public class GroupTests
{
    [Fact]
    public void Create_validates_the_name()
    {
        var group = Group.Create(GroupName.Create("Ban biên tập"));

        group.Name.Value.Should().Be("Ban biên tập");
        group.Members.Should().BeEmpty();
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void GroupName_rejects_empty_or_whitespace(string? raw)
        => FluentActions.Invoking(() => GroupName.Create(raw)).Should().Throw<DomainException>();

    [Fact]
    public void AddMember_is_idempotent()
    {
        var group = Group.Create(GroupName.Create("Editors"));
        var user = UserId.New();

        group.AddMember(user);
        group.AddMember(user);

        group.Members.Should().ContainSingle().Which.Should().Be(user);
    }

    [Fact]
    public void RemoveMember_is_idempotent_and_leaves_others_intact()
    {
        var group = Group.Create(GroupName.Create("Editors"));
        var staying = UserId.New();
        var leaving = UserId.New();
        group.AddMember(staying);
        group.AddMember(leaving);

        group.RemoveMember(leaving);
        group.RemoveMember(leaving);

        group.Members.Should().ContainSingle().Which.Should().Be(staying);
    }
}
