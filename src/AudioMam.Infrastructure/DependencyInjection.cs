using AudioMam.Application.Abstractions;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Infrastructure.Persistence;
using Microsoft.Extensions.DependencyInjection;

namespace AudioMam.Infrastructure;

/// <summary>Composition helpers for Infrastructure adapters.</summary>
public static class DependencyInjection
{
    /// <summary>Registers the Catalog persistence (Dapper/PostgreSQL): a scoped per-request session
    /// shared by the folder repository, the file read model, and the unit of work.</summary>
    public static IServiceCollection AddCatalogPersistence(this IServiceCollection services)
    {
        services.AddScoped<CatalogSession>();
        services.AddScoped<IFolderRepository, FolderRepository>();
        services.AddScoped<IFolderContentReader, FolderContentReader>();
        services.AddScoped<IUnitOfWork, UnitOfWork>();
        return services;
    }
}
