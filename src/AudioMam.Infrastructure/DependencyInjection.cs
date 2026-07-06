using AudioMam.Application.Abstractions;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Shell.Ports;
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

    /// <summary>Registers the Shell (Workspaces) persistence adapter. Rides the same scoped session
    /// and unit of work as the Catalog (one Postgres database) — call after AddCatalogPersistence.</summary>
    public static IServiceCollection AddShellPersistence(this IServiceCollection services)
    {
        services.AddScoped<IWorkspaceRepository, WorkspaceRepository>();
        return services;
    }
}
