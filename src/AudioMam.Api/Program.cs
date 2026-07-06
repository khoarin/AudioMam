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

app.UseMiddleware<CorrelationIdMiddleware>();      // T037
app.UseMiddleware<ExceptionHandlingMiddleware>();  // T038
app.UseAuthentication();
app.UseAuthorization();

app.MapAuthEndpoints();      // T027
app.MapSampleEndpoints();    // T028
app.MapCatalogEndpoints();   // Sprint 3 — folder tree; Sprint 8 — files, categories, statuses
app.MapGroupEndpoints();     // Sprint 8 — groups + membership
app.MapWorkspaceEndpoints(); // Sprint 7 — workspaces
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
