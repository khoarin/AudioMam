using AudioMam.Domain.Identity.Ports;
using AudioMam.Infrastructure.Auth;
using AudioMam.Infrastructure.Persistence;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace AudioMam.Tests;

/// <summary>
/// Boots the API in-memory for integration tests with a deterministic hardcoded credential and
/// the test-only error endpoint enabled. The auth services are replaced directly so the test
/// credential is authoritative regardless of configuration precedence.
/// </summary>
public sealed class TestWebAppFactory : WebApplicationFactory<Program>
{
    public const string Username = "admin";
    public const string Password = "pw-test";

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");

        builder.ConfigureAppConfiguration((_, cfg) =>
        {
            cfg.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["EnableTestEndpoints"] = "true",
            });
        });

        builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<IUserRepository>();
            services.RemoveAll<IAuthenticator>();
            services.AddSingleton<IUserRepository>(_ => new InMemoryUserRepository(Username));
            services.AddSingleton<IAuthenticator>(sp =>
                new HardcodedAuthenticator(Username, Password, sp.GetRequiredService<IUserRepository>()));
        });
    }
}
