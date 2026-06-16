using AudioMam.Api.Observability;
using AudioMam.Application.Sample;
using AudioMam.Domain.SharedKernel;

namespace AudioMam.Api.Endpoints;

public static class SampleEndpoints
{
    public static void MapSampleEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/sample", (RunSampleOperationUseCase useCase, HttpContext ctx) =>
        {
            var raw = ctx.Items.TryGetValue(CorrelationIdMiddleware.ItemKey, out var c) ? c?.ToString() : null;
            var correlationId = new CorrelationId(string.IsNullOrWhiteSpace(raw) ? CorrelationId.New().Value : raw);

            var result = useCase.Execute(correlationId);
            return Results.Ok(new
            {
                value = result.Value,
                generatedAt = result.GeneratedAt,
                correlationId = result.CorrelationId.Value,
            });
        }).RequireAuthorization();
    }
}
