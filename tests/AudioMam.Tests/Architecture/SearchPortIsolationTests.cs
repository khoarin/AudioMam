using System.Reflection;
using AudioMam.Application.Abstractions;
using AudioMam.Application.Auth;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Search.Ports;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Architecture;

/// <summary>
/// Guards the Elasticsearch swap seam (feature 021, research §6): search is reached only through the
/// <see cref="IFileSearchReader"/> port, declared in Application and implemented in Infrastructure,
/// so swapping PostgreSQL for Elasticsearch changes only Infrastructure + one DI line. If Application
/// or Domain ever referenced the Postgres adapter directly, the swap would leak across the boundary.
/// </summary>
public class SearchPortIsolationTests
{
    private static IEnumerable<string> ReferencedAudioMamAssemblies(Assembly assembly)
        => assembly.GetReferencedAssemblies()
            .Select(a => a.Name!)
            .Where(n => n.StartsWith("AudioMam.", StringComparison.Ordinal));

    [Fact]
    public void Search_query_port_is_declared_in_the_Application_layer()
    {
        typeof(IFileSearchReader).Assembly
            .Should().BeSameAs(typeof(SignInUseCase).Assembly,
                "the search port is the swap seam and must live in Application, not Infrastructure");
    }

    [Fact]
    public void Application_does_not_reference_the_Postgres_search_adapter_layer()
    {
        // The concrete PostgresFileSearchReader lives in AudioMam.Infrastructure; Application must not
        // reference that assembly at all (so it cannot name the adapter) — this is what makes the
        // reader swappable for an Elasticsearch adapter without touching Application/Domain/Api.
        ReferencedAudioMamAssemblies(typeof(IFileSearchReader).Assembly)
            .Should().NotContain("AudioMam.Infrastructure");
    }

    [Fact]
    public void Search_context_repository_ports_are_declared_in_the_Domain_layer()
    {
        // The Search context (profiles/history/preferences) is reached only through Domain ports whose
        // Dapper adapters live in Infrastructure — so Application/Domain never name a persistence type.
        var domain = typeof(UserId).Assembly;
        typeof(ISearchProfileRepository).Assembly.Should().BeSameAs(domain);
        typeof(ISearchHistoryRepository).Assembly.Should().BeSameAs(domain);
        typeof(IResultViewPreferenceRepository).Assembly.Should().BeSameAs(domain);
    }

    [Fact]
    public void Domain_does_not_reference_the_Infrastructure_layer()
    {
        // Persistence-ignorant Domain (§VII): the Search-context aggregates/ports must not depend on
        // the Dapper adapters that implement them.
        ReferencedAudioMamAssemblies(typeof(ISearchProfileRepository).Assembly)
            .Should().NotContain("AudioMam.Infrastructure");
    }
}
