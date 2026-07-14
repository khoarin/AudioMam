using AudioMam.Api.Configuration;
using AudioMam.Api.Endpoints;
using AudioMam.Api.FeatureFlags;
using AudioMam.Api.Observability;
using AudioMam.Application.Auth;
using AudioMam.Application.Sample;
using AudioMam.Domain.Identity.Ports;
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

// --- DDD composition: bounded-context modules (persistence adapters + use-case handlers) ---
builder.Services.AddCatalogModule();
builder.Services.AddShellModule();
builder.Services.AddSearchModule();
builder.Services.AddEditorModule();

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
