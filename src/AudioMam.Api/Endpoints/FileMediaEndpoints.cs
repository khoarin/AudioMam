using AudioMam.Application.Catalog;
using AudioMam.Application.Catalog.AttachRecording;
using AudioMam.Application.Catalog.DownloadFile;
using AudioMam.Application.Catalog.ExportFile;
using AudioMam.Application.Catalog.ImportFile;
using AudioMam.Application.Catalog.OpenMediaStream;
using AudioMam.Domain.Identity.Ports;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Net.Http.Headers;
using static AudioMam.Api.Endpoints.EndpointExtensions;

namespace AudioMam.Api.Endpoints;

/// <summary>
/// Catalog media HTTP surface: import (streamed multipart), range-capable preview streaming, record
/// attach, and the Delivery download/export. Rides the <c>Catalog</c> group; each endpoint adds its
/// story flag (Media / Delivery). All uploads lift Kestrel's body-size cap to the configured limit
/// and re-enforce it while copying (2 GiB media cap).
/// </summary>
public static class FileMediaEndpoints
{
    public static void MapFileMediaEndpoints(this IEndpointRouteBuilder app)
    {
        var folders = WithCatalogFlag(app.MapGroup("/api/folders").RequireAuthorization());
        var files = WithCatalogFlag(app.MapGroup("/api/files").RequireAuthorization());

        // POST /api/folders/{id}/files/import — Sprint 9 drag-drop import: ONE file per request
        // (multipart part "file"), streamed to staging without buffering; content-based format
        // reading; auto-uniquified name. Additionally gated by the Media flag (Principle III).
        WithMediaFlag(folders.MapPost("/{id:guid}/files/import",
            async (Guid id, HttpContext ctx, ImportFileHandler handler, IUserRepository users, MediaLimits limits, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                // Kestrel default is 30 MB — lift it to the configured limit (+1 MiB multipart
                // overhead) for this endpoint only. The store re-enforces the limit while copying.
                var sizeFeature = ctx.Features.Get<IHttpMaxRequestBodySizeFeature>();
                if (sizeFeature is { IsReadOnly: false })
                    sizeFeature.MaxRequestBodySize = limits.MaxUploadBytes + 1_048_576;
                if (ctx.Request.ContentLength is { } declared && declared > limits.MaxUploadBytes + 1_048_576)
                    throw new MediaTooLargeException(limits.MaxUploadBytes);

                if (!MediaTypeHeaderValue.TryParse(ctx.Request.ContentType, out var contentType)
                    || !contentType.MediaType.Equals("multipart/form-data", StringComparison.OrdinalIgnoreCase)
                    || HeaderUtilities.RemoveQuotes(contentType.Boundary).Value is not { Length: > 0 } boundary)
                {
                    return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest,
                        "catalog.media.invalid_request", "Expected a multipart/form-data upload.");
                }

                var reader = new MultipartReader(boundary, ctx.Request.Body);
                while (await reader.ReadNextSectionAsync(ct) is { } section)
                {
                    var disposition = section.GetContentDispositionHeader();
                    if (disposition is null || !disposition.IsFileDisposition()) continue;

                    var sourceName = HeaderUtilities.RemoveQuotes(disposition.FileName).Value ?? string.Empty;
                    var dto = await handler.ExecuteAsync(
                        new ImportFileCommand(id, OwnerId(ctx, users), sourceName, section.Body), ct);
                    return Results.Created($"/api/files/{dto.Id}", dto);
                }

                return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest,
                    "catalog.media.invalid_request", "The request contains no file part.");
            })));

        // GET /api/files/{id}/media — Sprint 9 preview streaming of the stored ORIGINAL bytes.
        // Range-capable (progressive playback of large files); read right required; denials use
        // the not-found shape. Additionally gated by the Media flag (Principle III).
        WithMediaFlag(files.MapGet("/{id:guid}/media",
            async (Guid id, OpenMediaStreamHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var media = await handler.ExecuteAsync(new OpenMediaStreamQuery(id, OwnerId(ctx, users)), ct);
                return Results.Stream(media.Content, media.ContentType, enableRangeProcessing: true);
            })));

        // POST /api/files/{id}/media — Sprint 19 recording: attach captured audio (multipart part
        // "file", streamed) as the media of an EXISTING empty file (the reserved recording
        // destination). Content-based format read; write right required; a non-empty target is never
        // overwritten. Same 2 GiB limit + streaming discipline as import. Gated by the Media flag.
        WithMediaFlag(files.MapPost("/{id:guid}/media",
            async (Guid id, HttpContext ctx, AttachRecordingHandler handler, IUserRepository users, MediaLimits limits, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var sizeFeature = ctx.Features.Get<IHttpMaxRequestBodySizeFeature>();
                if (sizeFeature is { IsReadOnly: false })
                    sizeFeature.MaxRequestBodySize = limits.MaxUploadBytes + 1_048_576;
                if (ctx.Request.ContentLength is { } declared && declared > limits.MaxUploadBytes + 1_048_576)
                    throw new MediaTooLargeException(limits.MaxUploadBytes);

                if (!MediaTypeHeaderValue.TryParse(ctx.Request.ContentType, out var contentType)
                    || !contentType.MediaType.Equals("multipart/form-data", StringComparison.OrdinalIgnoreCase)
                    || HeaderUtilities.RemoveQuotes(contentType.Boundary).Value is not { Length: > 0 } boundary)
                {
                    return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest,
                        "catalog.media.invalid_request", "Expected a multipart/form-data upload.");
                }

                var reader = new MultipartReader(boundary, ctx.Request.Body);
                while (await reader.ReadNextSectionAsync(ct) is { } section)
                {
                    var disposition = section.GetContentDispositionHeader();
                    if (disposition is null || !disposition.IsFileDisposition()) continue;

                    var sourceName = HeaderUtilities.RemoveQuotes(disposition.FileName).Value ?? string.Empty;
                    var dto = await handler.ExecuteAsync(
                        new AttachRecordingCommand(id, OwnerId(ctx, users), sourceName, section.Body), ct);
                    return Results.Ok(dto);
                }

                return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest,
                    "catalog.media.invalid_request", "The request contains no file part.");
            })));

        // GET /api/files/{id}/download — Sprint 12 US1: the file's ORIGINAL bytes served as an
        // attachment, unaltered (read right; not audited). Range-capable for resumable downloads.
        // Gated by the Delivery flag.
        WithDeliveryFlag(files.MapGet("/{id:guid}/download",
            async (Guid id, DownloadFileHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var download = await handler.ExecuteAsync(new DownloadFileQuery(id, OwnerId(ctx, users)), ct);
                var encoded = Uri.EscapeDataString(download.SuggestedFileName);
                ctx.Response.Headers.ContentDisposition = $"attachment; filename*=UTF-8''{encoded}";
                return Results.Stream(download.Content, download.ContentType, enableRangeProcessing: true);
            })));

        // POST /api/files/{id}/export — Sprint 12 US2: transcode to canonical broadcast format +
        // write a Dalet XML sidecar pair to the watch folder; records an `exported` history entry;
        // status untouched (read right). Gated by the Delivery flag.
        WithDeliveryFlag(files.MapPost("/{id:guid}/export",
            async (Guid id, ExportFileHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
                Results.Ok(await handler.ExecuteAsync(new ExportFileCommand(id, OwnerId(ctx, users)), ct)))));
    }
}
