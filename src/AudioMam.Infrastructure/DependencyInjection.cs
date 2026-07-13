using AudioMam.Application.Abstractions;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Editor.Ports;
using AudioMam.Domain.Identity.Ports;
using AudioMam.Domain.Search.Ports;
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
        services.AddScoped<IFileEntryRepository, FileEntryRepository>();
        services.AddScoped<ICategoryRepository, CategoryRepository>();
        services.AddScoped<IGroupRepository, GroupRepository>();
        services.AddScoped<IReferenceDataReader, ReferenceDataReader>();
        services.AddScoped<FolderAccessStore>();
        services.AddScoped<IFolderAccessReader>(sp => sp.GetRequiredService<FolderAccessStore>());
        services.AddScoped<IFolderAccessWriter>(sp => sp.GetRequiredService<FolderAccessStore>());
        services.AddScoped<IFolderContentReader, FolderContentReader>();
        services.AddScoped<ITrashReader, TrashReader>();
        services.AddScoped<IFileMediaRepository, FileMediaRepository>();
        services.AddScoped<IFileLinkRepository, FileLinkRepository>();
        services.AddScoped<IFileEdlRepository, FileEdlRepository>(); // Sprint 22 (feature 032, US4)
        services.AddScoped<FileHistoryRepository>();
        services.AddScoped<IFileHistoryRepository>(sp => sp.GetRequiredService<FileHistoryRepository>());
        services.AddScoped<IFileHistoryReader>(sp => sp.GetRequiredService<FileHistoryRepository>());
        services.AddScoped<ILanguageReader, LanguageReader>();
        // Feature 021 search: the query adapter (the Elasticsearch swap point — swap this one line for
        // an Elastic reader later) and the no-op indexer (Postgres needs no push indexing, research §6).
        services.AddScoped<IFileSearchReader, PostgresFileSearchReader>();
        services.AddScoped<IFileSearchIndexer, NoOpFileSearchIndexer>();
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

    /// <summary>Registers the Search context (feature 022) persistence adapters: the per-user
    /// result-view preference (and, in later sprints, profiles and history). Ordinary PostgreSQL
    /// persistence outside the search-engine swap seam — call after AddCatalogPersistence.</summary>
    public static IServiceCollection AddSearchPersistence(this IServiceCollection services)
    {
        services.AddScoped<IResultViewPreferenceRepository, ResultViewPreferenceRepository>();
        services.AddScoped<ISearchProfileRepository, SearchProfileRepository>();
        services.AddScoped<ISearchHistoryRepository, SearchHistoryRepository>();
        return services;
    }

    /// <summary>Registers the Editor context (feature 023) persistence adapter: per-user saved edits
    /// (EDL documents). Rides the same scoped session and unit of work as the Catalog (one Postgres
    /// database) — call after AddCatalogPersistence.</summary>
    public static IServiceCollection AddEditorPersistence(this IServiceCollection services)
    {
        services.AddScoped<IEditRepository, EditRepository>();
        services.AddScoped<IEditHistoryRepository, EditHistoryRepository>();
        services.AddScoped<IEditAssetRepository, EditAssetRepository>(); // Sprint 22 (feature 032, US2)
        return services;
    }
}
