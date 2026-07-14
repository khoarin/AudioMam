using AudioMam.Api.Configuration;
using AudioMam.Api.Endpoints;
using AudioMam.Api.FeatureFlags;
using AudioMam.Api.Observability;
using AudioMam.Application.Auth;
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
using AudioMam.Application.Sample;
using AudioMam.Application.Shell.CreateWorkspace;
using AudioMam.Application.Shell.DeleteWorkspace;
using AudioMam.Application.Shell.GetActiveWorkspace;
using AudioMam.Application.Shell.GetWorkspace;
using AudioMam.Application.Shell.ListWorkspaces;
using AudioMam.Application.Shell.SetActiveWorkspace;
using AudioMam.Application.Shell.SetDefaultWorkspace;
using AudioMam.Application.Shell.UpdateWorkspace;
using AudioMam.Domain.Identity.Ports;
using AudioMam.Infrastructure;
using AudioMam.Infrastructure.Auth;
using AudioMam.Infrastructure.Persistence;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.FeatureManagement;
using Serilog;
using Serilog.Formatting.Json;

var builder = WebApplication.CreateBuilder(args);

// --- Structured logging (Serilog, JSON) with correlation enrichment (T036) ---
builder.Host.UseSerilog((_, cfg) => cfg
    .MinimumLevel.Information()
    .Enrich.FromLogContext()
    .WriteTo.Console(new JsonFormatter()));

// --- Configuration management; fail fast on missing required config (T010) ---
builder.Services.Configure<AuthOptions>(builder.Configuration.GetSection(AuthOptions.SectionName));
var auth = builder.Configuration.GetSection(AuthOptions.SectionName).Get<AuthOptions>() ?? new AuthOptions();
if (string.IsNullOrWhiteSpace(auth.Username) || string.IsNullOrWhiteSpace(auth.Password))
    throw new InvalidOperationException("Auth:Username and Auth:Password must be configured.");

// --- DDD composition root: wire ports to adapters and use cases (T012) ---
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<IUserRepository>(_ => new InMemoryUserRepository(auth.Username));
builder.Services.AddSingleton<IAuthenticator>(sp =>
    new HardcodedAuthenticator(auth.Username, auth.Password, sp.GetRequiredService<IUserRepository>()));
builder.Services.AddScoped<SignInUseCase>();
builder.Services.AddScoped<RunSampleOperationUseCase>();
builder.Services.AddSingleton<IReadinessProbe, DefaultReadinessProbe>();

// --- Catalog (Sprint 3): persistence adapters + folder-tree use cases ---
builder.Services.AddCatalogPersistence();
builder.Services.AddScoped<CreateFolderHandler>();
builder.Services.AddScoped<BrowseFolderHandler>();
builder.Services.AddScoped<DeleteFolderHandler>();
builder.Services.AddScoped<RenameFolderHandler>();
builder.Services.AddScoped<ListRootFoldersHandler>();

// --- Catalog data completion (Sprint 8): file entries, reference data, groups ---
builder.Services.AddScoped<CreateFileEntryHandler>();
builder.Services.AddScoped<GetFileEntryHandler>();

// Sprint 9 — media import & storage (feature 015). The store root and limits come from the
// Media configuration section, resolved from the runtime IConfiguration (like CatalogSession)
// so host/test configuration overrides apply; the startup sweep clears staging leftovers (§1).
builder.Services.AddSingleton(sp => new AudioMam.Infrastructure.Media.MediaStoreOptions(
    sp.GetRequiredService<IConfiguration>()["Media:StorageRoot"]
        ?? throw new InvalidOperationException("Media:StorageRoot must be configured.")));
builder.Services.AddSingleton(sp => new MediaLimits(
    sp.GetRequiredService<IConfiguration>().GetValue<long?>("Media:MaxUploadBytes") ?? 2_147_483_648));
builder.Services.AddSingleton<AudioMam.Domain.Catalog.Ports.IMediaStore,
    AudioMam.Infrastructure.Media.FileSystemMediaStore>();
builder.Services.AddSingleton<AudioMam.Domain.Catalog.Ports.IAudioFormatReader,
    AudioMam.Infrastructure.Media.AudioFormatReader>();
builder.Services.AddScoped<ImportFileHandler>();
// Sprint 22 US3 (feature 032): save a client-rendered edit master INTO the catalog (mirror of Export).
builder.Services.AddScoped<AudioMam.Application.Catalog.SaveRenderedEdit.SaveRenderedEditHandler>();
// Sprint 22 US4 (feature 032): virtual EDL catalog files (save / reopen / in-place re-save).
builder.Services.AddScoped<AudioMam.Application.Catalog.SaveVirtualEdl.SaveVirtualEdlHandler>();
builder.Services.AddScoped<AudioMam.Application.Catalog.UpdateVirtualEdl.UpdateVirtualEdlHandler>();
builder.Services.AddScoped<AudioMam.Application.Catalog.GetVirtualEdl.GetVirtualEdlHandler>();
builder.Services.AddScoped<AudioMam.Application.Catalog.AttachRecording.AttachRecordingHandler>();
builder.Services.AddScoped<AudioMam.Application.Catalog.OpenMediaStream.OpenMediaStreamHandler>();

// Sprint 12 — multi-mode open, watch-folder export & MP3 download (feature 019). Transcoder +
// drop-folder are filesystem/FFmpeg adapters behind ports; config supplies the ffmpeg path,
// bitrate, drop-folder, and canonical format (research §1, §3, §7).
builder.Services.AddSingleton(sp => new AudioMam.Infrastructure.Media.TranscodeOptions(
    sp.GetRequiredService<IConfiguration>()["Ffmpeg:Path"] ?? "ffmpeg",
    sp.GetRequiredService<IConfiguration>().GetValue<int?>("Download:Mp3BitrateKbps") ?? 192));
builder.Services.AddSingleton(sp => new AudioMam.Infrastructure.Media.WatchFolderOptions(
    sp.GetRequiredService<IConfiguration>()["Export:DropFolder"]
        ?? throw new InvalidOperationException("Export:DropFolder must be configured.")));
builder.Services.AddSingleton(sp => new AudioMam.Application.Catalog.ExportFile.ExportSettings(
    sp.GetRequiredService<IConfiguration>()["Export:CanonicalFormat"] ?? "bwf"));
builder.Services.AddSingleton<AudioMam.Domain.Catalog.Ports.IAudioTranscoder,
    AudioMam.Infrastructure.Media.FfmpegAudioTranscoder>();
builder.Services.AddSingleton<AudioMam.Domain.Catalog.Ports.IWatchFolderExportStore,
    AudioMam.Infrastructure.Media.FileSystemWatchFolderExportStore>();
builder.Services.AddScoped<AudioMam.Application.Catalog.DownloadFile.DownloadFileHandler>();
builder.Services.AddScoped<AudioMam.Application.Catalog.ExportFile.ExportFileHandler>();

// Sprint 10 — file operations (feature 017): rename / move / copy / link / trash / restore.
builder.Services.AddScoped<AudioMam.Application.Catalog.RenameFileEntry.RenameFileEntryHandler>();
builder.Services.AddScoped<AudioMam.Application.Catalog.MoveFileEntry.MoveFileEntryHandler>();
builder.Services.AddScoped<AudioMam.Application.Catalog.CopyFileEntry.CopyFileEntryHandler>();
builder.Services.AddScoped<AudioMam.Application.Catalog.TrashFileEntry.TrashFileEntryHandler>();
builder.Services.AddScoped<AudioMam.Application.Catalog.RestoreFileEntry.RestoreFileEntryHandler>();
builder.Services.AddScoped<AudioMam.Application.Catalog.ListTrash.ListTrashHandler>();
builder.Services.AddScoped<AudioMam.Application.Catalog.CreateFileLink.CreateFileLinkHandler>();
builder.Services.AddScoped<AudioMam.Application.Catalog.RemoveFileLink.RemoveFileLinkHandler>();
// Sprint 11 — AM metadata, status & history (feature 018).
builder.Services.AddScoped<AudioMam.Application.Catalog.UpdateFileMetadata.UpdateFileMetadataHandler>();
builder.Services.AddScoped<AudioMam.Application.Catalog.GetLanguages.GetLanguagesHandler>();
builder.Services.AddScoped<AudioMam.Application.Catalog.ChangeFileStatus.ChangeFileStatusHandler>();
builder.Services.AddScoped<AudioMam.Application.Catalog.GetFileHistory.GetFileHistoryHandler>();
builder.Services.AddScoped<AudioMam.Application.Catalog.SearchFiles.SearchFilesHandler>();
builder.Services.AddScoped<CreateCategoryHandler>();
builder.Services.AddScoped<RenameCategoryHandler>();
builder.Services.AddScoped<DeleteCategoryHandler>();
builder.Services.AddScoped<ListCategoriesHandler>();
builder.Services.AddScoped<ListStatusesHandler>();
builder.Services.AddScoped<CreateGroupHandler>();
builder.Services.AddScoped<AddGroupMemberHandler>();
builder.Services.AddScoped<RemoveGroupMemberHandler>();
builder.Services.AddScoped<ListGroupsHandler>();
builder.Services.AddScoped<AudioMam.Application.Abstractions.IFolderAccessEvaluator, FolderAccessEvaluator>();
builder.Services.AddScoped<GetFolderAccessHandler>();
builder.Services.AddScoped<SetFolderAccessHandler>();

// --- Shell / Workspaces (Sprint 7): persistence adapter + use cases ---
builder.Services.AddShellPersistence();
builder.Services.AddScoped<CreateWorkspaceHandler>();
builder.Services.AddScoped<ListWorkspacesHandler>();
builder.Services.AddScoped<GetWorkspaceHandler>();
builder.Services.AddScoped<UpdateWorkspaceHandler>();
builder.Services.AddScoped<GetActiveWorkspaceHandler>();
builder.Services.AddScoped<SetActiveWorkspaceHandler>();
builder.Services.AddScoped<DeleteWorkspaceHandler>();
builder.Services.AddScoped<SetDefaultWorkspaceHandler>();

// --- Search context (Sprint 14, feature 022): view preference + saved profiles (history to follow) ---
builder.Services.AddSearchPersistence();
builder.Services.AddScoped<AudioMam.Application.Search.GetViewPreference.GetViewPreferenceHandler>();
builder.Services.AddScoped<AudioMam.Application.Search.SetViewPreference.SetViewPreferenceHandler>();
builder.Services.AddScoped<AudioMam.Application.Search.SaveProfile.SaveProfileHandler>();
builder.Services.AddScoped<AudioMam.Application.Search.ListProfiles.ListProfilesHandler>();
builder.Services.AddScoped<AudioMam.Application.Search.GetProfile.GetProfileHandler>();
builder.Services.AddScoped<AudioMam.Application.Search.RenameProfile.RenameProfileHandler>();
builder.Services.AddScoped<AudioMam.Application.Search.DeleteProfile.DeleteProfileHandler>();
builder.Services.AddScoped<AudioMam.Application.Search.RecordSearch.RecordSearchHandler>();
builder.Services.AddScoped<AudioMam.Application.Search.GetHistory.GetHistoryHandler>();
builder.Services.AddScoped<AudioMam.Application.Search.ClearHistory.ClearHistoryHandler>();

// --- Editor context (Sprint 15, feature 023): per-user saved edits (EDL documents) ---
builder.Services.AddEditorPersistence();
builder.Services.AddScoped<AudioMam.Application.Editor.SaveEdit.SaveEditHandler>();
builder.Services.AddScoped<AudioMam.Application.Editor.ListEdits.ListEditsHandler>();
builder.Services.AddScoped<AudioMam.Application.Editor.GetEdit.GetEditHandler>();
builder.Services.AddScoped<AudioMam.Application.Editor.RenameEdit.RenameEditHandler>();
builder.Services.AddScoped<AudioMam.Application.Editor.DeleteEdit.DeleteEditHandler>();
// Editor export (feature 029): download (US1) + watch-folder (US2) reuse the feature-019 transcoder /
// watch-folder store (singletons, above); the watch-folder path audits the saved edit via V11.
builder.Services.AddScoped<AudioMam.Application.Editor.ExportEditDownload.ExportEditDownloadHandler>();
builder.Services.AddScoped<AudioMam.Application.Editor.ExportEditToWatchFolder.ExportEditToWatchFolderHandler>();
// Editor assets (feature 032, US2): owner-scoped merge bounces — internal to the editor, not catalog files.
builder.Services.AddScoped<AudioMam.Application.Editor.SaveEditAsset.SaveEditAssetHandler>();
builder.Services.AddScoped<AudioMam.Application.Editor.GetEditAssetMedia.GetEditAssetMediaHandler>();

// --- Cookie authentication (Sprint 0 session); API returns 401/403 instead of redirects ---
builder.Services
    .AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(options =>
    {
        options.Cookie.Name = "amid";
        options.Cookie.HttpOnly = true;
        options.Cookie.SameSite = SameSiteMode.Strict;
        options.Events.OnRedirectToLogin = ctx =>
        {
            ctx.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return Task.CompletedTask;
        };
        options.Events.OnRedirectToAccessDenied = ctx =>
        {
            ctx.Response.StatusCode = StatusCodes.Status403Forbidden;
            return Task.CompletedTask;
        };
    });
builder.Services.AddAuthorization();

// --- Feature flags (T014) ---
builder.Services.AddFeatureManagement();

var app = builder.Build();

// Sprint 9 — clear stale media staging leftovers (>24 h) at startup (research §1).
await app.Services.GetRequiredService<AudioMam.Domain.Catalog.Ports.IMediaStore>()
    .SweepOrphansAsync(TimeSpan.FromHours(24), CancellationToken.None);

app.UseMiddleware<CorrelationIdMiddleware>();      // T037
app.UseMiddleware<ExceptionHandlingMiddleware>();  // T038
app.UseAuthentication();
app.UseAuthorization();

app.MapAuthEndpoints();      // T027
app.MapSampleEndpoints();    // T028
// Catalog surface, split by resource (Sprint 3+): folders, per-file lifecycle, media/delivery,
// editor-driven catalog writes (feature 032), reference data, and trash/links.
app.MapFolderEndpoints();
app.MapFileEndpoints();
app.MapFileMediaEndpoints();
app.MapEditorCatalogEndpoints();
app.MapReferenceDataEndpoints();
app.MapTrashLinkEndpoints();
app.MapGroupEndpoints();     // Sprint 8 — groups + membership
app.MapWorkspaceEndpoints(); // Sprint 7 — workspaces
app.MapSearchEndpoints();    // Sprint 14 — advanced-search per-user preferences (profiles/history to follow)
app.MapEditorEndpoints();       // Sprint 15 — per-user saved edits (EDL documents)
app.MapEditorExportEndpoints(); // feature 029 — client-rendered export (download / watch-folder)
app.MapEditorAssetEndpoints();  // feature 032 — merge edit assets
app.MapHealthEndpoints();    // T013
app.MapFeatureEndpoints();   // T014

// Test-only endpoint to exercise the global exception handler (enabled via configuration).
if (app.Configuration.GetValue<bool>("EnableTestEndpoints"))
{
    app.MapGet("/api/_test/boom", () => { throw new InvalidOperationException("Intentional test error."); })
        .AllowAnonymous();
}

app.Run();

/// <summary>Exposed for WebApplicationFactory-based integration tests.</summary>
public partial class Program;
