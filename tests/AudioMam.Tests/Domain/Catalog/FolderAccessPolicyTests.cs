using AudioMam.Domain;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Domain.Catalog;

/// <summary>
/// FolderAccessPolicy — the full allow/deny matrix (FR-011/FR-012, SC-004): owner ⇒ allow;
/// the first folder up the chain with explicit grants decides (override replaces inheritance);
/// union across the actor's groups; no grants anywhere ⇒ deny for non-owners.
/// </summary>
public class FolderAccessPolicyTests
{
    private static readonly UserId Owner = UserId.New();
    private static readonly UserId Actor = UserId.New();
    private static readonly GroupId Editors = GroupId.New();
    private static readonly GroupId Reporters = GroupId.New();

    private static AccessGrant Grant(GroupId group, params AccessRight[] rights)
        => AccessGrant.Create(group, rights);

    private static IReadOnlySet<AccessRight> Evaluate(
        IReadOnlyCollection<GroupId> memberships,
        params IReadOnlyCollection<AccessGrant>[] chainFolderToRoot)
        => FolderAccessPolicy.EffectiveRights(Actor, Owner, memberships, chainFolderToRoot);

    [Fact]
    public void Owner_always_holds_full_rights_even_with_no_grants()
    {
        var rights = FolderAccessPolicy.EffectiveRights(Owner, Owner, memberships: [], grantsFolderToRoot: [[]]);

        rights.Should().BeEquivalentTo(FolderAccessPolicy.FullRights);
    }

    [Fact]
    public void Member_holds_exactly_the_granted_actions()
    {
        var rights = Evaluate([Editors], [Grant(Editors, AccessRight.Browse, AccessRight.Read)]);

        rights.Should().BeEquivalentTo([AccessRight.Browse, AccessRight.Read]);
        rights.Should().NotContain(AccessRight.Write);
        rights.Should().NotContain(AccessRight.Delete);
    }

    [Fact]
    public void Non_member_is_denied_everything()
    {
        var rights = Evaluate([Reporters], [Grant(Editors, AccessRight.Browse, AccessRight.Read)]);

        rights.Should().BeEmpty();
    }

    [Fact]
    public void Child_with_no_explicit_grants_inherits_the_parents()
    {
        var rights = Evaluate(
            [Editors],
            [],                                              // the folder itself: no explicit grants
            [Grant(Editors, AccessRight.Browse)]);           // parent decides

        rights.Should().BeEquivalentTo([AccessRight.Browse]);
    }

    [Fact]
    public void Explicit_child_grants_replace_inherited_ones_for_the_subtree()
    {
        var rights = Evaluate(
            [Editors],
            [Grant(Reporters, AccessRight.Browse)],          // child decides — Editors not granted here
            [Grant(Editors, AccessRight.Browse, AccessRight.Read, AccessRight.Write)]);

        rights.Should().BeEmpty(); // the parent's generous grant is overridden, not merged
    }

    [Fact]
    public void Multi_group_membership_yields_the_union_of_grants()
    {
        var rights = Evaluate(
            [Editors, Reporters],
            [Grant(Editors, AccessRight.Browse, AccessRight.Read), Grant(Reporters, AccessRight.Write)]);

        rights.Should().BeEquivalentTo([AccessRight.Browse, AccessRight.Read, AccessRight.Write]);
    }

    [Fact]
    public void No_grants_anywhere_up_the_chain_denies_non_owners()
    {
        var rights = Evaluate([Editors], [], [], []);

        rights.Should().BeEmpty();
    }

    [Fact]
    public void An_empty_rights_grant_is_invalid()
        => FluentActions.Invoking(() => AccessGrant.Create(Editors, []))
            .Should().Throw<DomainException>();
}
