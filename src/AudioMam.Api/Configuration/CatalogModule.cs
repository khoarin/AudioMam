using AudioMam.Application.Catalog.BrowseFolder;
using AudioMam.Application.Catalog.Categories;
using AudioMam.Application.Catalog.CreateFileEntry;
using AudioMam.Application.Catalog.CreateFolder;
using AudioMam.Application.Catalog.DeleteFolder;
using AudioMam.Application.Catalog.FolderAccess;
using AudioMam.Application.Catalog.GetFileEntry;
using AudioMam.Application.Catalog.ImportFile;
using AudioMam.Application.Catalog.ListRootFolders;
using AudioMam.Application.Catalog.RenameFolder;
using AudioMam.Application.Identity.Groups;
using AudioMam.Infrastructure;
using AudioMam.Infrastructure.Persistence;

namespace AudioMam.Api.Configuration;

/// <summary>
/// Composition for the Catalog bounded context (Sprint 3–22): persistence adapters, the media /
/// transcode / watch-folder adapters (behind domain ports), and the folder / file / reference-data /
/// groups / delivery / editor-catalog use-case handlers. Wired once from <c>Program.cs</c>.
/// </summary>
public static class CatalogModule
{
    public static IServiceCollection AddCatalogModule(this IServiceCollection services)
    {
        // --- Catalog (Sprint 3): persistence adapters + folder-tree use cases ---
        services.AddCatalogPersistence();
        services.AddScoped<CreateFolderHandler>();
        services.AddScoped<BrowseFolderHandler>();
        services.AddScoped<DeleteFolderHandler>();
        services.AddScoped<RenameFolderHandler>();
        services.AddScoped<ListRootFoldersHandler>();

        // --- Catalog data completion (Sprint 8): file entries, reference data, groups ---
        services.AddScoped<CreateFileEntryHandler>();
        services.AddScoped<GetFileEntryHandler>();

        // Sprint 9 — media import & storage (feature 015). The store root and limits come from the
        // Media configuration section, resolved from the runtime IConfiguration (like CatalogSession)
        // so host/test configuration overrides apply; the startup sweep clears staging leftovers (§1).
        services.AddSingleton(sp => new AudioMam.Infrastructure.Media.MediaStoreOptions(
            sp.GetRequiredService<IConfiguration>()["Media:StorageRoot"]
                ?? throw new InvalidOperationException("Media:StorageRoot must be configured.")));
        services.AddSingleton(sp => new MediaLimits(
            sp.GetRequiredService<IConfiguration>().GetValue<long?>("Media:MaxUploadBytes") ?? 2_147_483_648));
        services.AddSingleton<AudioMam.Domain.Catalog.Ports.IMediaStore,
            AudioMam.Infrastructure.Media.FileSystemMediaStore>();
        services.AddSingleton<AudioMam.Domain.Catalog.Ports.IAudioFormatReader,
            AudioMam.Infrastructure.Media.AudioFormatReader>();
        services.AddScoped<ImportFileHandler>();
        // Sprint 22 US3 (feature 032): save a client-rendered edit master INTO the catalog (mirror of Export).
        services.AddScoped<AudioMam.Application.Catalog.SaveRenderedEdit.SaveRenderedEditHandler>();
        // Sprint 22 US4 (feature 032): virtual EDL catalog files (save / reopen / in-place re-save).
        services.AddScoped<AudioMam.Application.Catalog.SaveVirtualEdl.SaveVirtualEdlHandler>();
        services.AddScoped<AudioMam.Application.Catalog.UpdateVirtualEdl.UpdateVirtualEdlHandler>();
        services.AddScoped<AudioMam.Application.Catalog.GetVirtualEdl.GetVirtualEdlHandler>();
        services.AddScoped<AudioMam.Application.Catalog.AttachRecording.AttachRecordingHandler>();
        services.AddScoped<AudioMam.Application.Catalog.OpenMediaStream.OpenMediaStreamHandler>();

        // Sprint 12 — multi-mode open, watch-folder export & MP3 download (feature 019). Transcoder +
        // drop-folder are filesystem/FFmpeg adapters behind ports; config supplies the ffmpeg path,
        // bitrate, drop-folder, and canonical format (research §1, §3, §7).
        services.AddSingleton(sp => new AudioMam.Infrastructure.Media.TranscodeOptions(
            sp.GetRequiredService<IConfiguration>()["Ffmpeg:Path"] ?? "ffmpeg",
            sp.GetRequiredService<IConfiguration>().GetValue<int?>("Download:Mp3BitrateKbps") ?? 192));
        services.AddSingleton(sp => new AudioMam.Infrastructure.Media.WatchFolderOptions(
            sp.GetRequiredService<IConfiguration>()["Export:DropFolder"]
                ?? throw new InvalidOperationException("Export:DropFolder must be configured.")));
        services.AddSingleton(sp => new AudioMam.Application.Catalog.ExportFile.ExportSettings(
            sp.GetRequiredService<IConfiguration>()["Export:CanonicalFormat"] ?? "bwf"));
        services.AddSingleton<AudioMam.Domain.Catalog.Ports.IAudioTranscoder,
            AudioMam.Infrastructure.Media.FfmpegAudioTranscoder>();
        services.AddSingleton<AudioMam.Domain.Catalog.Ports.IWatchFolderExportStore,
            AudioMam.Infrastructure.Media.FileSystemWatchFolderExportStore>();
        services.AddScoped<AudioMam.Application.Catalog.DownloadFile.DownloadFileHandler>();
        services.AddScoped<AudioMam.Application.Catalog.ExportFile.ExportFileHandler>();

        // Sprint 10 — file operations (feature 017): rename / move / copy / link / trash / restore.
        services.AddScoped<AudioMam.Application.Catalog.RenameFileEntry.RenameFileEntryHandler>();
        services.AddScoped<AudioMam.Application.Catalog.MoveFileEntry.MoveFileEntryHandler>();
        services.AddScoped<AudioMam.Application.Catalog.CopyFileEntry.CopyFileEntryHandler>();
        services.AddScoped<AudioMam.Application.Catalog.TrashFileEntry.TrashFileEntryHandler>();
        services.AddScoped<AudioMam.Application.Catalog.RestoreFileEntry.RestoreFileEntryHandler>();
        services.AddScoped<AudioMam.Application.Catalog.ListTrash.ListTrashHandler>();
        services.AddScoped<AudioMam.Application.Catalog.CreateFileLink.CreateFileLinkHandler>();
        services.AddScoped<AudioMam.Application.Catalog.RemoveFileLink.RemoveFileLinkHandler>();
        // Sprint 11 — AM metadata, status & history (feature 018).
        services.AddScoped<AudioMam.Application.Catalog.UpdateFileMetadata.UpdateFileMetadataHandler>();
        services.AddScoped<AudioMam.Application.Catalog.GetLanguages.GetLanguagesHandler>();
        services.AddScoped<AudioMam.Application.Catalog.ChangeFileStatus.ChangeFileStatusHandler>();
        services.AddScoped<AudioMam.Application.Catalog.GetFileHistory.GetFileHistoryHandler>();
        services.AddScoped<AudioMam.Application.Catalog.SearchFiles.SearchFilesHandler>();
        services.AddScoped<CreateCategoryHandler>();
        services.AddScoped<RenameCategoryHandler>();
        services.AddScoped<DeleteCategoryHandler>();
        services.AddScoped<ListCategoriesHandler>();
        services.AddScoped<ListStatusesHandler>();
        services.AddScoped<CreateGroupHandler>();
        services.AddScoped<AddGroupMemberHandler>();
        services.AddScoped<RemoveGroupMemberHandler>();
        services.AddScoped<ListGroupsHandler>();
        services.AddScoped<AudioMam.Application.Abstractions.IFolderAccessEvaluator, FolderAccessEvaluator>();
        services.AddScoped<GetFolderAccessHandler>();
        services.AddScoped<SetFolderAccessHandler>();

        return services;
    }
}
