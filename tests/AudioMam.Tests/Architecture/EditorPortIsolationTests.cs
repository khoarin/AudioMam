using System.Reflection;
using AudioMam.Domain.Editor.Ports;
using AudioMam.Domain.Identity;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Architecture;

/// <summary>
/// Sprint 15 T035 (feature 023) — the Editor context is reached only through a Domain port whose Dapper
/// adapter lives in Infrastructure, so Application/Domain never name a persistence type (persistence-
/// ignorant Domain, §VII). Mirrors the Search-context isolation guard.
/// </summary>
public class EditorPortIsolationTests
{
    private static IEnumerable<string> ReferencedAudioMamAssemblies(Assembly assembly)
        => assembly.GetReferencedAssemblies()
            .Select(a => a.Name!)
            .Where(n => n.StartsWith("AudioMam.", StringComparison.Ordinal));

    [Fact]
    public void Editor_repository_port_is_declared_in_the_Domain_layer()
        => typeof(IEditRepository).Assembly.Should().BeSameAs(typeof(UserId).Assembly,
            "the edit repository is reached through a Domain port; its adapter lives in Infrastructure");

    [Fact]
    public void Domain_does_not_reference_the_Infrastructure_layer()
        => ReferencedAudioMamAssemblies(typeof(IEditRepository).Assembly)
            .Should().NotContain("AudioMam.Infrastructure");
}
