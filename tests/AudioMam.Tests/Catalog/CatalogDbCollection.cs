using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>Shares one API + PostgreSQL container across the Sprint 8 catalog test classes
/// (test-constitution §IX: share the container via a collection fixture; classes in a collection
/// run serially, so per-test <see cref="CatalogApiFactory.ResetAsync"/> keeps them isolated).</summary>
[CollectionDefinition(Name)]
public sealed class CatalogDbCollection : ICollectionFixture<CatalogApiFactory>
{
    public const string Name = "catalog-db";
}
