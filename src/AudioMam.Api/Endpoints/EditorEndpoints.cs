using System.Text.Json;
using AudioMam.Application.Catalog;                 // TranscodeFailedException / ExportSinkUnavailableException
using AudioMam.Application.Catalog.ImportFile;      // MediaLimits
using AudioMam.Application.Editor;
using AudioMam.Application.Editor.DeleteEdit;
using AudioMam.Application.Editor.ExportEditDownload;
using AudioMam.Application.Editor.ExportEditToWatchFolder;
using AudioMam.Application.Editor.GetEdit;
using AudioMam.Application.Editor.GetEditAssetMedia;
using AudioMam.Application.Editor.ListEdits;
using AudioMam.Application.Editor.RenameEdit;
using AudioMam.Application.Editor.SaveEdit;
using AudioMam.Application.Editor.SaveEditAsset;
using AudioMam.Domain;
using AudioMam.Domain.Catalog.Ports;                // TranscodeFormat
using AudioMam.Domain.Identity.Ports;
using Microsoft.AspNetCore.Http.Features;           // IHttpMaxRequestBodySizeFeature
using Microsoft.AspNetCore.WebUtilities;            // MultipartReader + content-disposition helpers
using Microsoft.FeatureManagement;
using Microsoft.Net.Http.Headers;                   // MediaTypeHeaderValue / HeaderUtilities

namespace AudioMam.Api.Endpoints;

public sealed record SaveEditBody(string Name, JsonElement Document);

public sealed record RenameEditBody(string Name);

/// <summary>
/// Editor HTTP surface for the per-user Editor context (Sprint 15, feature 023): saved edits (EDL
/// documents). The whole group requires an authenticated session and is gated behind the <c>Editor</c>
/// feature flag (404 when disabled, FR-017), mirroring the Search endpoints. Endpoints stay thin:
/// translate HTTP ↔ commands/queries and map application failures to RFC 7807 problems with stable
/// codes. The owner is the current authenticated user; the EDL document is passed through verbatim.
/// </summary>
public static class EditorEndpoints
{
    public static void MapEditorEndpoints(this IEndpointRouteBuilder app)
    {
        var group = app.MapGroup("/api/editor").RequireAuthorization();

        group.AddEndpointFilter(async (ctx, next) =>
        {
            var features = ctx.HttpContext.RequestServices.GetRequiredService<IFeatureManager>();
            if (!await features.IsEnabledAsync("Editor"))
                return Results.NotFound();
            return await next(ctx);
        });

        // GET /api/editor/edits — the caller's saved edits (private, per-user), newest first.
        group.MapGet("/edits",
            async (ListEditsHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
                Results.Ok(await handler.ExecuteAsync(new ListEditsQuery(OwnerId(ctx, users)), ct))));

        // POST /api/editor/edits — save an edit; re-using a name upserts it (FR-012).
        group.MapPost("/edits",
            async (SaveEditBody body, SaveEditHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(
                    new SaveEditCommand(OwnerId(ctx, users), body.Name, body.Document.GetRawText()), ct);
                return Results.Ok(dto);
            }));

        // GET /api/editor/edits/{id} — one edit's full EDL document (reopen — FR-013).
        group.MapGet("/edits/{id:guid}",
            async (Guid id, GetEditHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
                Results.Ok(await handler.ExecuteAsync(new GetEditQuery(OwnerId(ctx, users), id), ct))));

        // PUT /api/editor/edits/{id} — rename an edit (document unchanged).
        group.MapPut("/edits/{id:guid}",
            async (Guid id, RenameEditBody body, RenameEditHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(
                    new RenameEditCommand(OwnerId(ctx, users), id, body.Name), ct);
                return Results.Ok(dto);
            }));

        // DELETE /api/editor/edits/{id} — delete an edit (idempotent).
        group.MapDelete("/edits/{id:guid}",
            async (Guid id, DeleteEditHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                await handler.ExecuteAsync(new DeleteEditCommand(OwnerId(ctx, users), id), ct);
                return Results.NoContent();
            }));

        // POST /api/editor/exports/download — feature 029 US1: transcode a CLIENT-RENDERED PCM WAV
        // master (multipart parts "format", "name", then the streamed "master" file) to the chosen
        // rendition (mp3 | bwf) and stream it back as a download. Not audited. Editor-flag gated by
        // the group filter above; the master is bounded by the same 2 GiB media limit as import.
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
        // when "editId" is owned. Editor-flag gated by the group filter above.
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

        // POST /api/editor/assets — feature 032 US2: store a CLIENT-RENDERED merge bounce (multipart
        // part "master", streamed) as an owner-scoped edit asset — internal to the editor, never a
        // catalog file (clarification Q2). Same 2 GiB limit + streaming discipline as import.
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

    /// <summary>Map the wire format token ("mp3" | "bwf") to the transcoder's target rendition.</summary>
    private static bool TryParseRendition(string? value, out TranscodeFormat target)
    {
        switch (value)
        {
            case "mp3": target = TranscodeFormat.Mp3; return true;
            case "bwf": target = TranscodeFormat.BroadcastWav; return true;
            default: target = default; return false;
        }
    }

    private static Guid OwnerId(HttpContext ctx, IUserRepository users)
    {
        var username = ctx.User.Identity?.Name
            ?? throw new InvalidOperationException("Authenticated principal has no name.");
        var user = users.FindByUsername(username)
            ?? throw new InvalidOperationException($"Authenticated user '{username}' was not found.");
        return user.Id.Value;
    }

    private static async Task<IResult> Guard(HttpContext ctx, Func<Task<IResult>> action)
    {
        try
        {
            return await action();
        }
        catch (EditNotFoundException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status404NotFound,
                "editor.edit.not_found", "The edit was not found.");
        }
        catch (EditAssetNotFoundException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status404NotFound,
                "editor.asset.not_found", "The edit asset was not found.");
        }
        catch (UnsupportedMediaFormatException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest,
                "catalog.media.unsupported_format", "The content is not PCM WAV, BWF, or MPEG-1 Layer II.");
        }
        catch (MediaTooLargeException ex)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status413PayloadTooLarge,
                "catalog.media.too_large", $"The upload exceeds the maximum of {ex.MaxBytes} bytes.");
        }
        catch (DuplicateEditNameException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status409Conflict,
                "editor.edit.name_conflict", "A different edit already uses this name.");
        }
        catch (EditLimitReachedException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status409Conflict,
                "editor.edit.limit_reached", "The maximum number of saved edits has been reached.");
        }
        catch (TranscodeFailedException ex)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status422UnprocessableEntity,
                "catalog.media.transcode_failed", ex.Message);
        }
        catch (ExportSinkUnavailableException ex)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status503ServiceUnavailable,
                "catalog.export.sink_unavailable", ex.Message);
        }
        catch (DomainException ex)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest, "editor.invalid_request", ex.Message);
        }
    }
}
