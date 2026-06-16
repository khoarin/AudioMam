using AudioMam.Api.Observability;
using Microsoft.AspNetCore.Mvc;

namespace AudioMam.Api.Endpoints;

/// <summary>Builds Problem responses with a stable, locale-independent code for the client to localize.</summary>
public static class ApiProblems
{
    public static IResult Make(HttpContext ctx, int status, string code, string title)
    {
        var problem = new ProblemDetails { Title = title, Status = status };
        problem.Extensions["code"] = code;
        problem.Extensions["correlationId"] =
            ctx.Items.TryGetValue(CorrelationIdMiddleware.ItemKey, out var c) ? c?.ToString() : null;

        return Results.Json(problem, statusCode: status);
    }
}
