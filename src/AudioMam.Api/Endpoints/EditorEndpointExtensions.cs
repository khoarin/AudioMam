using AudioMam.Application.Catalog;
using AudioMam.Application.Editor;
using AudioMam.Domain;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Identity.Ports;
using Microsoft.FeatureManagement;

namespace AudioMam.Api.Endpoints;

/// <summary>
/// Shared plumbing for the Editor HTTP surface (edits, exports, assets), extracted so those endpoint
/// classes stay thin. The whole surface is gated behind the <c>Editor</c> feature flag (404 when off,
/// FR-017) and maps editor/media/export failures to RFC 7807 problems with stable codes. Editor
/// endpoints pull these in with <c>using static</c>.
/// </summary>
internal static class EditorEndpointExtensions
{
    /// <summary>The whole editor group requires an authenticated session and the <c>Editor</c> flag.</summary>
    public static RouteGroupBuilder RequireEditorFlag(RouteGroupBuilder group)
    {
        group.AddEndpointFilter(async (ctx, next) =>
        {
            var features = ctx.HttpContext.RequestServices.GetRequiredService<IFeatureManager>();
            if (!await features.IsEnabledAsync("Editor"))
                return Results.NotFound();
            return await next(ctx);
        });
        return group;
    }

    /// <summary>The current authenticated owner (shared with the catalog surface).</summary>
    public static Guid OwnerId(HttpContext ctx, IUserRepository users) => EndpointExtensions.OwnerId(ctx, users);

    /// <summary>Map the wire format token ("mp3" | "bwf") to the transcoder's target rendition.</summary>
    public static bool TryParseRendition(string? value, out TranscodeFormat target)
    {
        switch (value)
        {
            case "mp3": target = TranscodeFormat.Mp3; return true;
            case "bwf": target = TranscodeFormat.BroadcastWav; return true;
            default: target = default; return false;
        }
    }

    /// <summary>Run an editor endpoint action, translating editor/media/export failures to RFC 7807.</summary>
    public static async Task<IResult> Guard(HttpContext ctx, Func<Task<IResult>> action)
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
