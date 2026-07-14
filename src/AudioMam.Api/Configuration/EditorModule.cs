using AudioMam.Infrastructure;

namespace AudioMam.Api.Configuration;

/// <summary>Composition for the Editor context (Sprint 15, feature 023 onward): persistence adapter,
/// the saved-edit CRUD, the client-rendered export (feature 029), and the merge edit-asset (032 US2)
/// use cases. The export handlers reuse the feature-019 transcoder / watch-folder singletons wired in
/// <see cref="CatalogModule"/>.</summary>
public static class EditorModule
{
    public static IServiceCollection AddEditorModule(this IServiceCollection services)
    {
        services.AddEditorPersistence();
        services.AddScoped<AudioMam.Application.Editor.SaveEdit.SaveEditHandler>();
        services.AddScoped<AudioMam.Application.Editor.ListEdits.ListEditsHandler>();
        services.AddScoped<AudioMam.Application.Editor.GetEdit.GetEditHandler>();
        services.AddScoped<AudioMam.Application.Editor.RenameEdit.RenameEditHandler>();
        services.AddScoped<AudioMam.Application.Editor.DeleteEdit.DeleteEditHandler>();
        services.AddScoped<AudioMam.Application.Editor.ExportEditDownload.ExportEditDownloadHandler>();
        services.AddScoped<AudioMam.Application.Editor.ExportEditToWatchFolder.ExportEditToWatchFolderHandler>();
        services.AddScoped<AudioMam.Application.Editor.SaveEditAsset.SaveEditAssetHandler>();
        services.AddScoped<AudioMam.Application.Editor.GetEditAssetMedia.GetEditAssetMediaHandler>();
        return services;
    }
}
