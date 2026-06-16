namespace AudioMam.Api.Observability;

/// <summary>Result of a single readiness dependency check.</summary>
public sealed record DependencyCheck(string Name, bool Healthy);

/// <summary>Reports whether required dependencies are available (FR-014).</summary>
public interface IReadinessProbe
{
    IReadOnlyList<DependencyCheck> Check();
}

/// <summary>
/// Sprint 0 readiness probe. Persistence is in-memory, so the instance is ready once running;
/// real dependency checks (database, etc.) are added at Sprint 4.
/// </summary>
public sealed class DefaultReadinessProbe : IReadinessProbe
{
    public IReadOnlyList<DependencyCheck> Check() => new[] { new DependencyCheck("self", true) };
}

public static class HealthEndpoints
{
    public static void MapHealthEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/health/live", () => Results.Ok(new { status = "healthy" }))
            .AllowAnonymous();

        app.MapGet("/api/health/ready", (IReadinessProbe probe) =>
        {
            var checks = probe.Check();
            var ready = checks.All(c => c.Healthy);
            var payload = new
            {
                status = ready ? "healthy" : "unhealthy",
                readiness = ready ? "ready" : "not-ready",
                checks = checks.Select(c => new { name = c.Name, status = c.Healthy ? "healthy" : "unhealthy" }),
            };

            return ready
                ? Results.Ok(payload)
                : Results.Json(payload, statusCode: StatusCodes.Status503ServiceUnavailable);
        }).AllowAnonymous();
    }
}
