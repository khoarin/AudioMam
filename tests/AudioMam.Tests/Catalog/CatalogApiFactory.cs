using System.Net.Http.Json;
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

    async Task IAsyncLifetime.InitializeAsync()
    {
        await _db.StartAsync();
        await ApplyMigrationAsync(_db.GetConnectionString(), "V2__catalog_folders.sql");
        await ApplyMigrationAsync(_db.GetConnectionString(), "V4__catalog_reference_permissions.sql");
    }

    async Task IAsyncLifetime.DisposeAsync()
    {
        await _db.DisposeAsync();
        await base.DisposeAsync();
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.ConfigureAppConfiguration((_, cfg) =>
            cfg.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:Catalog"] = _db.GetConnectionString(),
                ["FeatureManagement:Catalog"] = "true",
            }));
        builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<IUserRepository>();
            services.RemoveAll<IAuthenticator>();
            services.AddSingleton<IUserRepository>(_ => new InMemoryUserRepository(Username));
            services.AddSingleton<IAuthenticator>(sp =>
                new HardcodedAuthenticator(Username, Password, sp.GetRequiredService<IUserRepository>()));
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
