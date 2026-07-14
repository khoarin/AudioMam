using System.Text.Json;
using AudioMam.Application.Catalog;
using AudioMam.Application.Catalog.GetVirtualEdl;
using AudioMam.Application.Catalog.ImportFile;
using AudioMam.Application.Catalog.SaveRenderedEdit;
using AudioMam.Application.Catalog.SaveVirtualEdl;
using AudioMam.Application.Catalog.UpdateVirtualEdl;
using AudioMam.Domain.Identity.Ports;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Net.Http.Headers;
using static AudioMam.Api.Endpoints.EndpointExtensions;

namespace AudioMam.Api.Endpoints;

/// <summary>Feature 032 US4: the client-owned envelope + its CLIENT-SUPPLIED source references.</summary>
public sealed record SaveVirtualEdlBody(string Name, JsonElement Document, Guid[] ReferencedFileIds);

public sealed record UpdateVirtualEdlBody(JsonElement Document, Guid[] ReferencedFileIds);

/// <summary>
/// Sprint 22 (feature 032) editor-driven catalog writes: save a client-rendered edit master as a
/// managed file (from-edit — the mirror of Export 029) and the virtual EDL save/reopen/re-save.
/// Rides the <c>Catalog</c> group and is additionally gated by the <c>Editor</c> flag (Principle III).
/// </summary>
public static class EditorCatalogEndpoints
{
    public static void MapEditorCatalogEndpoints(this IEndpointRouteBuilder app)
    {
        var folders = WithCatalogFlag(app.MapGroup("/api/folders").RequireAuthorization());
        var files = WithCatalogFlag(app.MapGroup("/api/files").RequireAuthorization());

        // POST /api/folders/{id}/files/from-edit — Sprint 22 US3 (feature 032): save a CLIENT-
        // RENDERED edit master (multipart parts "name", "format" = pcm_wav|bwf, then the streamed
        // "master") as a NEW managed catalog file — the mirror image of Export (029). Same limits
        // and streaming discipline as import; gated by the Editor flag (Principle III).
        WithEditorFlag(folders.MapPost("/{id:guid}/files/from-edit",
            async (Guid id, HttpContext ctx, SaveRenderedEditHandler handler, IUserRepository users, MediaLimits limits, CancellationToken ct) =>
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

                string? name = null;
                string? format = null;
                var reader = new MultipartReader(boundary, ctx.Request.Body);
                while (await reader.ReadNextSectionAsync(ct) is { } section)
                {
                    var disposition = section.GetContentDispositionHeader();
                    if (disposition is null) continue;

                    if (disposition.IsFileDisposition()
                        && HeaderUtilities.RemoveQuotes(disposition.Name).Value == "master")
                    {
                        if (string.IsNullOrWhiteSpace(name) || string.IsNullOrWhiteSpace(format))
                            return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest,
                                "catalog.media.invalid_request",
                                "Missing 'name'/'format' (send them before 'master').");

                        var dto = await handler.ExecuteAsync(
                            new SaveRenderedEditCommand(id, OwnerId(ctx, users), name!, format!, section.Body), ct);
                        return Results.Created($"/api/files/{dto.Id}", dto);
                    }

                    if (disposition.IsFormDisposition())
                    {
                        var field = HeaderUtilities.RemoveQuotes(disposition.Name).Value;
                        using var sr = new StreamReader(section.Body);
                        var value = await sr.ReadToEndAsync(ct);
                        if (field == "name") name = value;
                        else if (field == "format") format = value;
                    }
                }

                return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest,
                    "catalog.media.invalid_request", "The request contains no 'master' part.");
            })));

        // POST /api/folders/{id}/files/edl — Sprint 22 US4 (feature 032): save the working edit as
        // a NEW virtual EDL catalog file (kind=edl, no media; the envelope stored verbatim). The
        // reference list is client-supplied (Q11 — the server never parses the envelope).
        WithEditorFlag(folders.MapPost("/{id:guid}/files/edl",
            async (Guid id, SaveVirtualEdlBody body, SaveVirtualEdlHandler handler,
                   HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(
                    new SaveVirtualEdlCommand(
                        id, OwnerId(ctx, users), body.Name, body.Document.GetRawText(), body.ReferencedFileIds),
                    ct);
                return Results.Created($"/api/files/{dto.Id}", dto);
            })));

        // GET /api/files/{id}/edl — Sprint 22 US4: the stored envelope, verbatim (reopen — FR-012).
        WithEditorFlag(files.MapGet("/{id:guid}/edl",
            async (Guid id, GetVirtualEdlHandler handler,
                   HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(new GetVirtualEdlQuery(id, OwnerId(ctx, users)), ct);
                return Results.Text($"{{\"document\":{dto.Document}}}", "application/json");
            })));

        // PUT /api/files/{id}/edl — Sprint 22 US4 (Q8): re-save a reopened virtual EDL IN PLACE
        // (new content version + EdlUpdated history); Save-as-new uses the POST above instead.
        WithEditorFlag(files.MapPut("/{id:guid}/edl",
            async (Guid id, UpdateVirtualEdlBody body, UpdateVirtualEdlHandler handler,
                   HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                await handler.ExecuteAsync(
                    new UpdateVirtualEdlCommand(
                        id, OwnerId(ctx, users), body.Document.GetRawText(), body.ReferencedFileIds),
                    ct);
                return Results.NoContent();
            })));
    }
}
