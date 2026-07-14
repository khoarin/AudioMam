using AudioMam.Application.Catalog;
using AudioMam.Domain;
using AudioMam.Domain.Identity.Ports;
using Microsoft.FeatureManagement;

namespace AudioMam.Api.Endpoints;

/// <summary>
/// Shared plumbing for the catalog HTTP surface, extracted so the per-resource endpoint classes
/// (folders, files, media, editor-catalog, reference data, trash/links, search) stay thin. Each
/// endpoint class pulls these in with <c>using static</c> so the call sites read unchanged:
/// <c>WithFileOpsFlag(group.MapPost(...))</c>, <c>Guard(ctx, ...)</c>, <c>OwnerId(ctx, users)</c>.
/// </summary>
internal static class EndpointExtensions
{
    /// <summary>The whole catalog group requires an authenticated session and is gated behind the
    /// <c>Catalog</c> feature flag (404 when disabled, FR-017) — indistinguishable from absent.</summary>
    public static RouteGroupBuilder WithCatalogFlag(RouteGroupBuilder group) => RequireFlag(group, "Catalog");

    /// <summary>Per-endpoint <c>Catalog</c> gate — used to keep the quick-search endpoint (which lives
    /// on the Search group in <see cref="SearchEndpoints"/>) gated by BOTH Catalog and Search, exactly
    /// as it was on the Catalog group.</summary>
    public static RouteHandlerBuilder WithCatalogFlag(RouteHandlerBuilder endpoint) => RequireFlag(endpoint, "Catalog");

    /// <summary>Sprint 10 file-operation surface rides the Catalog group but is additionally hidden
    /// while the <c>FileOps</c> flag is off (Principle III) — 404, like absent.</summary>
    public static RouteHandlerBuilder WithFileOpsFlag(RouteHandlerBuilder endpoint) => RequireFlag(endpoint, "FileOps");

    /// <summary>Sprint 11 metadata/status/history surface — hidden while the <c>Metadata</c> flag is off.</summary>
    public static RouteHandlerBuilder WithMetadataFlag(RouteHandlerBuilder endpoint) => RequireFlag(endpoint, "Metadata");

    /// <summary>Sprint 22 (feature 032) editor-driven catalog writes — hidden while the <c>Editor</c> flag is off.</summary>
    public static RouteHandlerBuilder WithEditorFlag(RouteHandlerBuilder endpoint) => RequireFlag(endpoint, "Editor");

    /// <summary>Sprint 9 media surface — hidden while the <c>Media</c> flag is off.</summary>
    public static RouteHandlerBuilder WithMediaFlag(RouteHandlerBuilder endpoint) => RequireFlag(endpoint, "Media");

    /// <summary>Sprint 12 delivery surface (download / export) — hidden while the <c>Delivery</c> flag is off.</summary>
    public static RouteHandlerBuilder WithDeliveryFlag(RouteHandlerBuilder endpoint) => RequireFlag(endpoint, "Delivery");

    /// <summary>Sprint 13 search surface — hidden while the <c>Search</c> flag is off.</summary>
    public static RouteHandlerBuilder WithSearchFlag(RouteHandlerBuilder endpoint) => RequireFlag(endpoint, "Search");

    private static RouteGroupBuilder RequireFlag(RouteGroupBuilder group, string flag)
    {
        group.AddEndpointFilter(async (ctx, next) =>
        {
            var features = ctx.HttpContext.RequestServices.GetRequiredService<IFeatureManager>();
            if (!await features.IsEnabledAsync(flag))
                return Results.NotFound();
            return await next(ctx);
        });
        return group;
    }

    private static RouteHandlerBuilder RequireFlag(RouteHandlerBuilder endpoint, string flag)
    {
        endpoint.AddEndpointFilter(async (ctx, next) =>
        {
            var features = ctx.HttpContext.RequestServices.GetRequiredService<IFeatureManager>();
            if (!await features.IsEnabledAsync(flag))
                return Results.NotFound();
            return await next(ctx);
        });
        return endpoint;
    }

    public static Guid OwnerId(HttpContext ctx, IUserRepository users)
    {
        var username = ctx.User.Identity?.Name
            ?? throw new InvalidOperationException("Authenticated principal has no name.");
        var user = users.FindByUsername(username)
            ?? throw new InvalidOperationException($"Authenticated user '{username}' was not found.");
        return user.Id.Value;
    }

    /// <summary>
    /// Run an endpoint action, translating domain/application failures to RFC 7807 problems with
    /// stable codes the client localizes (FR-010/FR-016). Every catalog endpoint wraps its body here.
    /// </summary>
    public static async Task<IResult> Guard(HttpContext ctx, Func<Task<IResult>> action)
    {
        try
        {
            return await action();
        }
        catch (DuplicateFolderNameException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status409Conflict,
                "catalog.folder.duplicate_name", "A folder with this name already exists here.");
        }
        catch (DuplicateFileNameException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status409Conflict,
                "catalog.file.duplicate_name", "A file with this name already exists in this folder.");
        }
        catch (FolderNotFoundException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status404NotFound,
                "catalog.folder.not_found", "The folder was not found.");
        }
        catch (FileEntryNotFoundException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status404NotFound,
                "catalog.file.not_found", "The file was not found.");
        }
        catch (UnknownReferenceException ex)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status422UnprocessableEntity,
                "catalog.reference.unknown", ex.Message);
        }
        catch (CategoryNotFoundException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status404NotFound,
                "catalog.category.not_found", "The category was not found.");
        }
        catch (DuplicateCategoryNameException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status409Conflict,
                "catalog.category.duplicate_name", "A category with this name already exists at this level.");
        }
        catch (CategoryInUseException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status409Conflict,
                "catalog.category.in_use", "The category has children or is referenced by live files.");
        }
        catch (SystemCategoryException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status409Conflict,
                "catalog.category.system_node", "The category is a protected system node.");
        }
        catch (AccessDeniedException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status403Forbidden,
                "catalog.access.denied", "The required right is not granted.");
        }
        catch (FileLinkedException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status409Conflict,
                "catalog.file.linked", "The file is linked into other folders; remove the links first.");
        }
        catch (FileReferencedByEdlException ex)
        {
            // Feature 032 US4 (Q11): a WARNING, not a hard block — the client shows the referencing
            // virtual EDLs and retries with ?confirm=true to proceed.
            var problem = new Microsoft.AspNetCore.Mvc.ProblemDetails
            {
                Title = "One or more virtual EDL files reference this file.",
                Status = StatusCodes.Status409Conflict,
            };
            problem.Extensions["code"] = "catalog.file.referenced_by_edl";
            problem.Extensions["referencedBy"] = ex.ReferencedBy.Select(r => new { id = r.Id, name = r.Name }).ToArray();
            return Results.Json(problem, statusCode: StatusCodes.Status409Conflict);
        }
        catch (NotAnEdlFileException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status409Conflict,
                "catalog.file.not_edl", "The file is not a virtual EDL.");
        }
        catch (RestoreFolderDeletedException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status409Conflict,
                "catalog.file.restore_folder_deleted", "The original folder is deleted; the file cannot be restored.");
        }
        catch (DuplicateLinkException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status409Conflict,
                "catalog.link.duplicate", "The file is already linked into that folder.");
        }
        catch (SameFolderLinkException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status409Conflict,
                "catalog.link.same_folder", "The file already lives in that folder.");
        }
        catch (LinkNotFoundException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status404NotFound,
                "catalog.link.not_found", "The link was not found.");
        }
        catch (FolderContainsLinkedFilesException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status409Conflict,
                "catalog.folder.contains_linked_files", "The folder contains files linked elsewhere; remove those links first.");
        }
        catch (FileTrashedException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status409Conflict,
                "catalog.file.trashed", "The file is in the trash; restore it before editing.");
        }
        catch (StatusProtectedException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status409Conflict,
                "catalog.file.status_protected", "The file's current status is protected; it cannot be trashed.");
        }
        catch (UnsupportedMediaFormatException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest,
                "catalog.media.unsupported_format", "The content is not PCM WAV, BWF, or MPEG-1 Layer II.");
        }
        catch (CorruptMediaException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest,
                "catalog.media.corrupt_content", "The audio content is corrupt or truncated.");
        }
        catch (MediaTooLargeException ex)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status413PayloadTooLarge,
                "catalog.media.too_large", $"The upload exceeds the maximum of {ex.MaxBytes} bytes.");
        }
        catch (MediaNameExhaustedException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest,
                "catalog.media.name_exhausted", "No unique name could be derived for the imported file.");
        }
        catch (NoMediaException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status404NotFound,
                "catalog.media.no_media", "The file entry has no media.");
        }
        catch (FileAlreadyHasMediaException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status409Conflict,
                "catalog.media.already_has_media", "The file already has media and cannot be recorded into.");
        }
        catch (TranscodeFailedException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status422UnprocessableEntity,
                "catalog.media.transcode_failed", "The audio could not be transcoded.");
        }
        catch (ExportSinkUnavailableException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status503ServiceUnavailable,
                "catalog.export.sink_unavailable", "The export destination is unavailable.");
        }
        catch (SearchQueryTooShortException)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest,
                "catalog.search.query_too_short", "The search query is too short.");
        }
        catch (DomainException ex)
        {
            return ApiProblems.Make(ctx, StatusCodes.Status400BadRequest, DomainErrorCode(ex), ex.Message);
        }
    }

    /// <summary>Maps a domain validation failure to the entity-specific stable code by the
    /// message's subject ("File name…", "Category…", "Folder…", AM field names).</summary>
    private static string DomainErrorCode(DomainException ex)
    {
        // Sprint 11 (feature 018): AM field validations name their field ("Description may not
        // exceed…", "Keyword …") — one stable code, the message carries the field specifics.
        string[] metadataSubjects = ["Description", "Author", "Editor", "Source", "Keyword"];
        if (metadataSubjects.Any(subject => ex.Message.StartsWith(subject, StringComparison.Ordinal)))
            return "catalog.file.invalid_metadata";

        var isDepth = ex.Message.Contains("depth", StringComparison.OrdinalIgnoreCase);
        if (ex.Message.StartsWith("Access", StringComparison.Ordinal))
            return "catalog.access.invalid_grant";
        if (ex.Message.StartsWith("Category", StringComparison.Ordinal))
            return isDepth ? "catalog.category.depth_exceeded" : "catalog.category.invalid_name";
        if (ex.Message.StartsWith("File", StringComparison.Ordinal))
            return "catalog.file.invalid_name";
        return isDepth ? "catalog.folder.depth_exceeded" : "catalog.folder.invalid_name";
    }
}
