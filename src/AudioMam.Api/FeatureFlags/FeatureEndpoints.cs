using Microsoft.FeatureManagement;

namespace AudioMam.Api.FeatureFlags;

public static class FeatureEndpoints
{
    /// <summary>Exposes current feature-flag state so the web client can hide unfinished work (FR-008).</summary>
    public static void MapFeatureEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/features", async (IFeatureManager features) =>
        {
            var result = new List<object>();
            await foreach (var name in features.GetFeatureNamesAsync())
            {
                result.Add(new { name, enabled = await features.IsEnabledAsync(name) });
            }

            return Results.Ok(result);
        }).AllowAnonymous();
    }
}
