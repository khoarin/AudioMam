using AudioMam.Domain.SharedKernel;
using Serilog.Context;

namespace AudioMam.Api.Observability;

/// <summary>
/// Assigns or propagates a correlation id per request, echoes it on the response header, and
/// enriches all log entries for the request scope (FR-006).
/// </summary>
public sealed class CorrelationIdMiddleware
{
    public const string HeaderName = "X-Correlation-Id";
    public const string ItemKey = "CorrelationId";

    private readonly RequestDelegate _next;

    public CorrelationIdMiddleware(RequestDelegate next) => _next = next;

    public async Task Invoke(HttpContext context)
    {
        var incoming = context.Request.Headers[HeaderName].ToString();
        var id = string.IsNullOrWhiteSpace(incoming) ? CorrelationId.New().Value : incoming;

        context.Items[ItemKey] = id;
        context.Response.Headers[HeaderName] = id;

        using (LogContext.PushProperty(ItemKey, id))
        {
            await _next(context);
        }
    }
}
