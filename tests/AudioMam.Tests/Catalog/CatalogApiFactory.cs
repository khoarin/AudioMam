using System.Net.Http.Json;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Identity.Ports;
using AudioMam.Infrastructure.Auth;
using AudioMam.Infrastructure.Persistence;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Npgsql;
using Testcontainers.PostgreSql;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Boots the API against a throwaway PostgreSQL container (Testcontainers) with the real Catalog
/// schema applied from the Flyway migration, and a deterministic test credential. Lets the Catalog
/// endpoints + Dapper repository be exercised end-to-end against a real database.
/// </summary>
public sealed class CatalogApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    public const string Username = "admin";
    public const string Password = "pw-test";

    private readonly PostgreSqlContainer _db = new PostgreSqlBuilder().WithImage("postgres:16").Build();

    /// <summary>Direct database access for tests that seed extra users/groups or verify raw state.</summary>
    public string ConnectionString => _db.GetConnectionString();

    /// <summary>Throwaway media-store root for this factory instance (Sprint 9).</summary>
    public string MediaRoot { get; } = Path.Combine(
        Path.GetTempPath(), "audiomam-tests-media", Guid.NewGuid().ToString("N"));

    /// <summary>Throwaway watch-folder export drop-folder for this factory instance (Sprint 12).</summary>
    public string ExportRoot { get; } = Path.Combine(
        Path.GetTempPath(), "audiomam-tests-export", Guid.NewGuid().ToString("N"));

    /// <summary>Deterministic test doubles for the Sprint 12 transcode/export ports (no ffmpeg /
    /// no real drop-folder needed for HTTP contract tests; the real adapters are covered by their
    /// own tests). Toggles let a test simulate failure paths.</summary>
    public FakeAudioTranscoder Transcoder { get; } = new();

    public FakeWatchFolderExportStore ExportStore { get; } = new();

    async Task IAsyncLifetime.InitializeAsync()
    {
        await _db.StartAsync();
        await ApplyMigrationAsync(_db.GetConnectionString(), "V2__catalog_folders.sql");
        await ApplyMigrationAsync(_db.GetConnectionString(), "V3__workspaces.sql");
        await ApplyMigrationAsync(_db.GetConnectionString(), "V4__catalog_reference_permissions.sql");
        await ApplyMigrationAsync(_db.GetConnectionString(), "V5__file_media.sql");
        await ApplyMigrationAsync(_db.GetConnectionString(), "V6__file_links.sql");
        await ApplyMigrationAsync(_db.GetConnectionString(), "V7__file_metadata_history.sql");
        await ApplyMigrationAsync(_db.GetConnectionString(), "V8__file_search.sql");
        await ApplyMigrationAsync(_db.GetConnectionString(), "V9__search_profiles_history.sql");
        await ApplyMigrationAsync(_db.GetConnectionString(), "V10__editor_edits.sql");
        await ApplyMigrationAsync(_db.GetConnectionString(), "V11__editor_edit_history.sql");
        await ApplyMigrationAsync(_db.GetConnectionString(), "V12__editor_edit_assets.sql");
        await ApplyMigrationAsync(_db.GetConnectionString(), "V13__file_kinds_and_edl.sql");
    }

    async Task IAsyncLifetime.DisposeAsync()
    {
        await _db.DisposeAsync();
        await base.DisposeAsync();
        if (Directory.Exists(MediaRoot)) Directory.Delete(MediaRoot, recursive: true);
        if (Directory.Exists(ExportRoot)) Directory.Delete(ExportRoot, recursive: true);
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.ConfigureAppConfiguration((_, cfg) =>
            cfg.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:Catalog"] = _db.GetConnectionString(),
                ["FeatureManagement:Catalog"] = "true",
                ["FeatureManagement:Media"] = "true",
                ["FeatureManagement:FileOps"] = "true",
                ["FeatureManagement:Metadata"] = "true",
                ["FeatureManagement:Delivery"] = "true",
                ["FeatureManagement:Search"] = "true",
                ["FeatureManagement:Editor"] = "true",
                ["Media:StorageRoot"] = MediaRoot,
                ["Export:DropFolder"] = ExportRoot,
                ["Export:CanonicalFormat"] = "bwf",
                ["Download:Mp3BitrateKbps"] = "192",
            }));
        builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<IUserRepository>();
            services.RemoveAll<IAuthenticator>();
            services.AddSingleton<IUserRepository>(_ => new InMemoryUserRepository(Username));
            services.AddSingleton<IAuthenticator>(sp =>
                new HardcodedAuthenticator(Username, Password, sp.GetRequiredService<IUserRepository>()));

            // Sprint 12: substitute the ffmpeg/filesystem adapters with deterministic fakes so
            // HTTP contract tests need neither ffmpeg nor a real drop-folder.
            services.RemoveAll<IAudioTranscoder>();
            services.RemoveAll<IWatchFolderExportStore>();
            services.AddSingleton<IAudioTranscoder>(Transcoder);
            services.AddSingleton<IWatchFolderExportStore>(ExportStore);
        });
    }

    /// <summary>An HTTP client with an active session (the Catalog endpoints require auth).</summary>
    public async Task<HttpClient> CreateAuthenticatedClientAsync()
    {
        var client = CreateClient();
        var login = await client.PostAsJsonAsync("/api/auth/login", new { username = Username, password = Password });
        login.EnsureSuccessStatusCode();
        return client;
    }

    /// <summary>Reset catalog + non-seed reference data so each test starts clean while the V4
    /// seeds (admin user, Default group, Uncategorized, statuses) stay intact (tests in a class run serially).</summary>
    public async Task ResetAsync()
    {
        await using var conn = new NpgsqlConnection(_db.GetConnectionString());
        await conn.OpenAsync();

        await using (var cmd = new NpgsqlCommand(
            "TRUNCATE catalog.files, catalog.folder_access_grants, catalog.folders CASCADE;", conn))
        {
            await cmd.ExecuteNonQueryAsync();
        }

        // Sprint 14 (feature 022): the per-user Search context tables — no FK to catalog, so a plain
        // truncate keeps each test's profiles/history/view-preference isolated.
        await using (var cmd = new NpgsqlCommand(
            "TRUNCATE search.profiles, search.history, search.result_view_preference;", conn))
        {
            await cmd.ExecuteNonQueryAsync();
        }

        // Sprint 15 (feature 023) + feature 029: per-user saved edits and their export history — no FK
        // to catalog; CASCADE also clears editor.edit_history (its FK → editor.edits) so tests isolate.
        await using (var cmd = new NpgsqlCommand("TRUNCATE editor.edits, editor.edit_history CASCADE;", conn))
        {
            await cmd.ExecuteNonQueryAsync();
        }

        // Sprint 22 (feature 032, US2): owner-scoped merge bounces — no FK; plain truncate isolates tests.
        await using (var cmd = new NpgsqlCommand("TRUNCATE editor.edit_assets;", conn))
        {
            await cmd.ExecuteNonQueryAsync();
        }

        // Non-system category nodes, leaf-first (self-FK forbids deleting a parent before its children).
        while (true)
        {
            await using var cmd = new NpgsqlCommand(
                "DELETE FROM catalog.categories WHERE is_system = false " +
                "AND id NOT IN (SELECT parent_id FROM catalog.categories WHERE parent_id IS NOT NULL);", conn);
            if (await cmd.ExecuteNonQueryAsync() == 0) break;
        }

        await using (var cmd = new NpgsqlCommand(
            $"""
            DELETE FROM identity.group_members
                WHERE group_id <> '{SeedIds.DefaultGroup.Value}' OR user_id <> '{SeedIds.AdminUser.Value}';
            DELETE FROM identity.users WHERE id <> '{SeedIds.AdminUser.Value}';
            DELETE FROM identity.groups WHERE id <> '{SeedIds.DefaultGroup.Value}';
            """, conn))
        {
            await cmd.ExecuteNonQueryAsync();
        }
    }

    private static async Task ApplyMigrationAsync(string connectionString, string fileName)
    {
        var sql = await File.ReadAllTextAsync(FindMigrationFile(fileName));
        await using var conn = new NpgsqlConnection(connectionString);
        await conn.OpenAsync();
        await using var cmd = new NpgsqlCommand(sql, conn);
        await cmd.ExecuteNonQueryAsync();
    }

    private static string FindMigrationFile(string fileName)
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir is not null; dir = dir.Parent)
        {
            var path = Path.Combine(dir.FullName, "infrastructure", "postgres", "migration", fileName);
            if (File.Exists(path)) return path;
        }
        throw new FileNotFoundException($"{fileName} not found above the test base directory.");
    }
}
