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

namespace AudioMam.Tests.Shell;

/// <summary>
/// Boots the API against a throwaway PostgreSQL container (Testcontainers) with the real Flyway
/// migrations applied (V2 catalog + V3 workspaces), and a deterministic test credential. Lets the
/// Workspaces endpoints + Dapper repository be exercised end-to-end against a real database.
/// </summary>
public sealed class WorkspacesApiFactory : WebApplicationFactory<Program>, IAsyncLifetime
{
    public const string Username = "admin";
    public const string Password = "pw-test";

    private readonly PostgreSqlContainer _db = new PostgreSqlBuilder().WithImage("postgres:16").Build();

    async Task IAsyncLifetime.InitializeAsync()
    {
        await _db.StartAsync();
        await ApplyMigrationAsync(_db.GetConnectionString(), "V2__catalog_folders.sql");
        await ApplyMigrationAsync(_db.GetConnectionString(), "V3__workspaces.sql");
        await ApplyMigrationAsync(_db.GetConnectionString(), "V4__catalog_reference_permissions.sql");
        await ApplyMigrationAsync(_db.GetConnectionString(), "V5__file_media.sql");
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
                ["FeatureManagement:Workspaces"] = "true",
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

    /// <summary>An HTTP client with an active session (the Workspaces endpoints require auth).</summary>
    public async Task<HttpClient> CreateAuthenticatedClientAsync()
    {
        var client = CreateClient();
        var login = await client.PostAsJsonAsync("/api/auth/login", new { username = Username, password = Password });
        login.EnsureSuccessStatusCode();
        return client;
    }

    /// <summary>Truncate shell tables so each test starts clean (tests in a class run serially).</summary>
    public async Task ResetAsync()
    {
        await using var conn = new NpgsqlConnection(_db.GetConnectionString());
        await conn.OpenAsync();
        await using var cmd = new NpgsqlCommand(
            "TRUNCATE shell.workspace_ui_state, shell.workspaces CASCADE;", conn);
        await cmd.ExecuteNonQueryAsync();
    }

    /// <summary>Delete a workspace row directly in the database (exercises ON DELETE SET NULL
    /// without depending on the DELETE endpoint — e.g. "deleted from another session").</summary>
    public async Task DeleteWorkspaceRowAsync(Guid workspaceId)
    {
        await using var conn = new NpgsqlConnection(_db.GetConnectionString());
        await conn.OpenAsync();
        await using var cmd = new NpgsqlCommand("DELETE FROM shell.workspaces WHERE id = @id", conn);
        cmd.Parameters.AddWithValue("id", workspaceId);
        await cmd.ExecuteNonQueryAsync();
    }

    /// <summary>Direct read of the persisted ui-state row (for ON DELETE SET NULL assertions).</summary>
    public async Task<(Guid? ActiveWorkspaceId, bool ActiveIsBuiltin)?> ReadUiStateRowAsync(Guid ownerId)
    {
        await using var conn = new NpgsqlConnection(_db.GetConnectionString());
        await conn.OpenAsync();
        await using var cmd = new NpgsqlCommand(
            "SELECT active_workspace_id, active_is_builtin FROM shell.workspace_ui_state WHERE owner_id = @owner", conn);
        cmd.Parameters.AddWithValue("owner", ownerId);
        await using var reader = await cmd.ExecuteReaderAsync();
        if (!await reader.ReadAsync()) return null;
        return (reader.IsDBNull(0) ? null : reader.GetGuid(0), reader.GetBoolean(1));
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
