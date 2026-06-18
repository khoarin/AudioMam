using System.Reflection;
using AudioMam.Application.Auth;
using AudioMam.Application.Catalog.CreateFolder;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Identity;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Architecture;

/// <summary>Guards the DDD onion dependency rule (constitution-csharp-backend §I/§XIII).</summary>
public class DependencyRuleTests
{
    private static IEnumerable<string> ReferencedAudioMamAssemblies(Assembly assembly)
        => assembly.GetReferencedAssemblies()
            .Select(a => a.Name!)
            .Where(n => n.StartsWith("AudioMam.", StringComparison.Ordinal));

    [Fact]
    public void Domain_depends_on_nothing_internal()
    {
        var domain = typeof(AuthorizedUser).Assembly;
        ReferencedAudioMamAssemblies(domain).Should().BeEmpty(
            "the Domain layer must not depend on any other AudioMam layer");
    }

    [Fact]
    public void Application_depends_only_on_Domain()
    {
        var application = typeof(SignInUseCase).Assembly;
        var refs = ReferencedAudioMamAssemblies(application).ToList();

        refs.Should().Contain("AudioMam.Domain");
        refs.Should().NotContain("AudioMam.Infrastructure");
        refs.Should().NotContain("AudioMam.Api");
    }

    [Fact]
    public void Catalog_domain_lives_in_the_dependency_free_Domain_assembly()
    {
        // The Catalog bounded context is part of the Domain assembly, which depends on nothing.
        typeof(Folder).Assembly.Should().BeSameAs(typeof(AuthorizedUser).Assembly);
        ReferencedAudioMamAssemblies(typeof(Folder).Assembly).Should().BeEmpty(
            "the Catalog Domain code must not depend on any other AudioMam layer");
    }

    [Fact]
    public void Catalog_application_depends_only_on_Domain()
    {
        var refs = ReferencedAudioMamAssemblies(typeof(CreateFolderHandler).Assembly).ToList();
        refs.Should().Contain("AudioMam.Domain");
        refs.Should().NotContain("AudioMam.Infrastructure");
        refs.Should().NotContain("AudioMam.Api");
    }
}
