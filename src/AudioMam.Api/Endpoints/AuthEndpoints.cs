using System.Security.Claims;
using AudioMam.Application.Auth;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;

namespace AudioMam.Api.Endpoints;

public sealed record LoginRequest(string Username, string Password);

public static class AuthEndpoints
{
    public static void MapAuthEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/auth");

        group.MapPost("/login", async (LoginRequest req, SignInUseCase signIn, HttpContext ctx) =>
        {
            if (string.IsNullOrWhiteSpace(req.Username) || string.IsNullOrWhiteSpace(req.Password))
                return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest,
                    "auth.invalid_request", "Username and password are required.");

            var result = signIn.Execute(req.Username, req.Password);
            if (!result.Succeeded)
                return ApiProblems.Make(ctx, StatusCodes.Status401Unauthorized,
                    "auth.invalid_credentials", "Invalid credentials.");

            var identity = new ClaimsIdentity(
                new[] { new Claim(ClaimTypes.Name, result.Username!) },
                CookieAuthenticationDefaults.AuthenticationScheme);
            await ctx.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, new ClaimsPrincipal(identity));

            return Results.NoContent();
        }).AllowAnonymous();

        group.MapPost("/logout", async (HttpContext ctx) =>
        {
            await ctx.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            return Results.NoContent();
        });

        // Session probe: 204 when the session cookie is valid, 401 otherwise. Lets the SPA restore
        // the authenticated view on reload (so a refresh keeps the user on the app, not the login).
        group.MapGet("/session", () => Results.NoContent()).RequireAuthorization();
    }
}
