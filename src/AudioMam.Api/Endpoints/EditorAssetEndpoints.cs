using AudioMam.Application.Catalog.ImportFile;   // MediaLimits
using AudioMam.Application.Editor.GetEditAssetMedia;
using AudioMam.Application.Editor.SaveEditAsset;
using AudioMam.Domain.Identity.Ports;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.Net.Http.Headers;
using static AudioMam.Api.Endpoints.EditorEndpointExtensions;

namespace AudioMam.Api.Endpoints;

/// <summary>
/// Editor edit-asset HTTP surface (feature 032 US2): store a client-rendered merge bounce as an
/// owner-scoped edit asset — internal to the editor, never a catalog file (clarification Q2) — and
/// stream it back for playback/decode. Rides the <c>Editor</c> group.
/// </summary>
public static class EditorAssetEndpoints
{
    public static void MapEditorAssetEndpoints(this IEndpointRouteBuilder app)
    {
        var group = RequireEditorFlag(app.MapGroup("/api/editor").RequireAuthorization());

        // POST /api/editor/assets — feature 032 US2: store a CLIENT-RENDERED merge bounce (multipart
        // part "master", streamed) as an owner-scoped edit asset. Same 2 GiB limit + streaming
        // discipline as import.
        group.MapPost("/assets",
            async (HttpContext ctx, SaveEditAssetHandler handler, IUserRepository users, MediaLimits limits, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var ownerId = OwnerId(ctx, users);

                var sizeFeature = ctx.Features.Get<IHttpMaxRequestBodySizeFeature>();
                if (sizeFeature is { IsReadOnly: false })
                    sizeFeature.MaxRequestBodySize = limits.MaxUploadBytes + 1_048_576;

                if (!MediaTypeHeaderValue.TryParse(ctx.Request.ContentType, out var contentType)
                    || !contentType.MediaType.Equals("multipart/form-data", StringComparison.OrdinalIgnoreCase)
                    || HeaderUtilities.RemoveQuotes(contentType.Boundary).Value is not { Length: > 0 } boundary)
                {
                    return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest,
                        "editor.asset.invalid_request", "Expected a multipart/form-data upload.");
                }

                var reader = new MultipartReader(boundary, ctx.Request.Body);
                while (await reader.ReadNextSectionAsync(ct) is { } section)
                {
                    var disposition = section.GetContentDispositionHeader();
                    if (disposition is null || !disposition.IsFileDisposition()) continue;

                    var dto = await handler.ExecuteAsync(new SaveEditAssetCommand(ownerId, section.Body), ct);
                    return Results.Created($"/api/editor/assets/{dto.Id}", dto);
                }

                return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest,
                    "editor.asset.invalid_request", "The request contains no 'master' part.");
            }));

        // GET /api/editor/assets/{id}/media — feature 032 US2: stream an edit asset's rendered audio
        // for playback/decode. Owner-scoped (a foreign id reads as not-found); range-capable like the
        // catalog media endpoint so the editor can seek while decoding.
        group.MapGet("/assets/{id:guid}/media",
            async (Guid id, GetEditAssetMediaHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var media = await handler.ExecuteAsync(new GetEditAssetMediaQuery(id, OwnerId(ctx, users)), ct);
                return Results.Stream(media.Content, media.ContentType, enableRangeProcessing: true);
            }));
    }
}
