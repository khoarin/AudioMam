using AudioMam.Application.Catalog.ImportFile;   // MediaLimits
using AudioMam.Application.Editor.ExportEditDownload;
using AudioMam.Application.Editor.ExportEditToWatchFolder;
using AudioMam.Domain.Identity.Ports;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Net.Http.Headers;
using static AudioMam.Api.Endpoints.EditorEndpointExtensions;

namespace AudioMam.Api.Endpoints;

/// <summary>
/// Editor export HTTP surface (feature 029): transcode a client-rendered PCM WAV master to the chosen
/// rendition and either stream it back as a download (US1) or write it to the watch folder (US2).
/// Rides the <c>Editor</c> group; the master is bounded by the same 2 GiB media limit as import.
/// </summary>
public static class EditorExportEndpoints
{
    public static void MapEditorExportEndpoints(this IEndpointRouteBuilder app)
    {
        var group = RequireEditorFlag(app.MapGroup("/api/editor").RequireAuthorization());

        // POST /api/editor/exports/download — feature 029 US1: transcode a CLIENT-RENDERED PCM WAV
        // master (multipart parts "format", "name", then the streamed "master" file) to the chosen
        // rendition (mp3 | bwf) and stream it back as a download. Not audited.
        group.MapPost("/exports/download",
            async (HttpContext ctx, ExportEditDownloadHandler handler, IUserRepository users, MediaLimits limits, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                _ = OwnerId(ctx, users); // require an authenticated user

                var sizeFeature = ctx.Features.Get<IHttpMaxRequestBodySizeFeature>();
                if (sizeFeature is { IsReadOnly: false })
                    sizeFeature.MaxRequestBodySize = limits.MaxUploadBytes + 1_048_576;

                if (!MediaTypeHeaderValue.TryParse(ctx.Request.ContentType, out var contentType)
                    || !contentType.MediaType.Equals("multipart/form-data", StringComparison.OrdinalIgnoreCase)
                    || HeaderUtilities.RemoveQuotes(contentType.Boundary).Value is not { Length: > 0 } boundary)
                {
                    return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest,
                        "editor.export.invalid_request", "Expected a multipart/form-data upload.");
                }

                string? format = null;
                string? name = null;
                var reader = new MultipartReader(boundary, ctx.Request.Body);
                while (await reader.ReadNextSectionAsync(ct) is { } section)
                {
                    var disposition = section.GetContentDispositionHeader();
                    if (disposition is null) continue;

                    // The streamed master (last part) → transcode + stream back once we have format+name.
                    if (disposition.IsFileDisposition()
                        && HeaderUtilities.RemoveQuotes(disposition.Name).Value == "master")
                    {
                        if (!TryParseRendition(format, out var target) || string.IsNullOrWhiteSpace(name))
                            return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest,
                                "editor.export.invalid_request",
                                "Missing or invalid 'format'/'name' (send them before 'master').");

                        var download = await handler.ExecuteAsync(
                            new ExportEditDownloadCommand(section.Body, name!, target), ct);
                        var encoded = Uri.EscapeDataString(download.SuggestedFileName);
                        ctx.Response.Headers.ContentDisposition = $"attachment; filename*=UTF-8''{encoded}";
                        return Results.Stream(download.Content, download.ContentType);
                    }

                    if (disposition.IsFormDisposition())
                    {
                        var field = HeaderUtilities.RemoveQuotes(disposition.Name).Value;
                        using var sr = new StreamReader(section.Body);
                        var value = await sr.ReadToEndAsync(ct);
                        if (field == "format") format = value;
                        else if (field == "name") name = value;
                    }
                }

                return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest,
                    "editor.export.invalid_request", "The request contains no 'master' part.");
            }));

        // POST /api/editor/exports/watch-folder — feature 029 US2: transcode a CLIENT-RENDERED PCM WAV
        // master (multipart parts "format", "name", optional "editId", then the streamed "master") and
        // write it to the configured drop-folder as an atomic, unique-named pair; audits the saved edit
        // when "editId" is owned.
        group.MapPost("/exports/watch-folder",
            async (HttpContext ctx, ExportEditToWatchFolderHandler handler, IUserRepository users, MediaLimits limits, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var actorId = OwnerId(ctx, users);

                var sizeFeature = ctx.Features.Get<IHttpMaxRequestBodySizeFeature>();
                if (sizeFeature is { IsReadOnly: false })
                    sizeFeature.MaxRequestBodySize = limits.MaxUploadBytes + 1_048_576;

                if (!MediaTypeHeaderValue.TryParse(ctx.Request.ContentType, out var contentType)
                    || !contentType.MediaType.Equals("multipart/form-data", StringComparison.OrdinalIgnoreCase)
                    || HeaderUtilities.RemoveQuotes(contentType.Boundary).Value is not { Length: > 0 } boundary)
                {
                    return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest,
                        "editor.export.invalid_request", "Expected a multipart/form-data upload.");
                }

                string? format = null;
                string? name = null;
                string? editIdRaw = null;
                var reader = new MultipartReader(boundary, ctx.Request.Body);
                while (await reader.ReadNextSectionAsync(ct) is { } section)
                {
                    var disposition = section.GetContentDispositionHeader();
                    if (disposition is null) continue;

                    if (disposition.IsFileDisposition()
                        && HeaderUtilities.RemoveQuotes(disposition.Name).Value == "master")
                    {
                        if (!TryParseRendition(format, out var target) || string.IsNullOrWhiteSpace(name))
                            return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest,
                                "editor.export.invalid_request",
                                "Missing or invalid 'format'/'name' (send them before 'master').");

                        Guid? editId = Guid.TryParse(editIdRaw, out var parsed) ? parsed : null;
                        var result = await handler.ExecuteAsync(
                            new ExportEditToWatchFolderCommand(section.Body, name!, target, editId, actorId), ct);
                        return Results.Ok(result);
                    }

                    if (disposition.IsFormDisposition())
                    {
                        var field = HeaderUtilities.RemoveQuotes(disposition.Name).Value;
                        using var sr = new StreamReader(section.Body);
                        var value = await sr.ReadToEndAsync(ct);
                        if (field == "format") format = value;
                        else if (field == "name") name = value;
                        else if (field == "editId") editIdRaw = value;
                    }
                }

                return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest,
                    "editor.export.invalid_request", "The request contains no 'master' part.");
            }));
    }
}
