using AudioMam.Application.Catalog;
using AudioMam.Application.Catalog.AttachRecording;
using AudioMam.Application.Catalog.BrowseFolder;
using AudioMam.Application.Catalog.Categories;
using AudioMam.Application.Catalog.ChangeFileStatus;
using AudioMam.Application.Catalog.CreateFileEntry;
using AudioMam.Application.Catalog.CopyFileEntry;
using AudioMam.Application.Catalog.CreateFileLink;
using AudioMam.Application.Catalog.CreateFolder;
using AudioMam.Application.Catalog.DeleteFolder;
using AudioMam.Application.Catalog.DownloadFile;
using AudioMam.Application.Catalog.ExportFile;
using AudioMam.Application.Catalog.FolderAccess;
using AudioMam.Application.Catalog.GetFileEntry;
using AudioMam.Application.Catalog.GetFileHistory;
using AudioMam.Application.Catalog.GetLanguages;
using AudioMam.Application.Catalog.UpdateFileMetadata;
using AudioMam.Application.Catalog.ImportFile;
using AudioMam.Application.Catalog.ListRootFolders;
using AudioMam.Application.Catalog.SaveRenderedEdit;
using AudioMam.Application.Catalog.ListTrash;
using AudioMam.Application.Catalog.MoveFileEntry;
using AudioMam.Application.Catalog.OpenMediaStream;
using AudioMam.Application.Catalog.RenameFileEntry;
using AudioMam.Application.Catalog.RemoveFileLink;
using AudioMam.Application.Catalog.RenameFolder;
using AudioMam.Application.Catalog.RestoreFileEntry;
using AudioMam.Application.Catalog.Search;
using AudioMam.Application.Catalog.SearchFiles;
using AudioMam.Application.Catalog.TrashFileEntry;
using AudioMam.Domain;
using AudioMam.Domain.Identity.Ports;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.FeatureManagement;
using Microsoft.Net.Http.Headers;

namespace AudioMam.Api.Endpoints;

public sealed record CreateFolderBody(string Name, Guid? ParentId, bool? IsPersonal);

public sealed record RenameFolderBody(string Name);

public sealed record CreateFileEntryBody(
    string Name, string? Title, Guid? GroupId, Guid? CategoryId, Guid? StatusId);

public sealed record RenameFileBody(string Name);

public sealed record ChangeFileStatusBody(Guid StatusId);

/// <summary>The full editable AM field set — a whole-form save (feature 018 US1).</summary>
public sealed record UpdateFileMetadataBody(
    string? Title, Guid GroupId, Guid CategoryId, string? Description, string? Author,
    string? Editor, string? Source, Guid? LanguageId, DateTimeOffset? AirAt, string[]? Keywords);

public sealed record MoveFileBody(Guid TargetFolderId);

public sealed record CopyFileBody(Guid TargetFolderId, string Mode);

public sealed record CreateFileLinkBody(Guid FolderId);

/// <summary>Feature 032 US4: the client-owned envelope + its CLIENT-SUPPLIED source references.</summary>
public sealed record SaveVirtualEdlBody(string Name, System.Text.Json.JsonElement Document, Guid[] ReferencedFileIds);

public sealed record UpdateVirtualEdlBody(System.Text.Json.JsonElement Document, Guid[] ReferencedFileIds);

public sealed record CreateCategoryBody(string Name, Guid? ParentId);

public sealed record RenameCategoryBody(string Name);

public sealed record SetFolderAccessBody(IReadOnlyList<AccessGrantDto> Grants);

/// <summary>
/// Catalog folder-tree HTTP surface (Sprint 3). The whole group requires an authenticated session
/// and is gated behind the <c>Catalog</c> feature flag (404 when disabled, FR-017). Endpoints stay
/// thin: translate HTTP ↔ commands/queries and map domain failures to RFC 7807 problems with stable
/// codes the client localizes (FR-010/FR-016). The owner is the current authenticated user.
/// </summary>
public static class CatalogEndpoints
{
    public static void MapCatalogEndpoints(this IEndpointRouteBuilder app)
    {
        var group = WithCatalogFlag(app.MapGroup("/api/folders").RequireAuthorization());
        var files = WithCatalogFlag(app.MapGroup("/api/files").RequireAuthorization());
        var categories = WithCatalogFlag(app.MapGroup("/api/categories").RequireAuthorization());
        var statuses = WithCatalogFlag(app.MapGroup("/api/statuses").RequireAuthorization());
        var trash = WithCatalogFlag(app.MapGroup("/api/trash").RequireAuthorization());
        var linksGroup = WithCatalogFlag(app.MapGroup("/api/links").RequireAuthorization());
        var languages = WithCatalogFlag(app.MapGroup("/api/languages").RequireAuthorization());
        var search = WithCatalogFlag(app.MapGroup("/api/search").RequireAuthorization());

        // GET /api/search?q= — Sprint 13 (feature 021), extended by Sprint 14 (feature 022) with
        // boolean operators in `q`, structured filters (name/title/date/duration), and a sort. Duration
        // arrives as whole seconds on the wire and converts to milliseconds for the domain (T016 unit
        // boundary). Permission-scoped; gated by the Search flag (404 when off, FR-014/FR-018).
        WithSearchFlag(search.MapGet("",
            async (string? q, string? nameContains, string? titleContains,
                   string? dateField, DateTimeOffset? dateFrom, DateTimeOffset? dateTo,
                   long? durationFromSec, long? durationToSec, string? sortField, string? sortDirection,
                   SearchFilesHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var filters = SearchFilters.Create(
                    nameContains, titleContains, ParseDateField(dateField), dateFrom, dateTo,
                    ToMilliseconds(durationFromSec), ToMilliseconds(durationToSec));
                var sort = new SearchSort(ParseSortField(sortField), ParseSortDirection(sortDirection));
                return Results.Ok(await handler.ExecuteAsync(
                    new SearchFilesQuery(q, OwnerId(ctx, users), filters, sort), ct));
            })));

        // GET /api/languages — Sprint 11: the fixed language pick-list for the AM form.
        WithMetadataFlag(languages.MapGet("",
            async (GetLanguagesHandler handler, HttpContext ctx, CancellationToken ct) =>
            await Guard(ctx, async () => Results.Ok(await handler.ExecuteAsync(ct)))));

        // DELETE /api/links/{id} — Sprint 10 US5: remove a link appearance (write on its folder).
        WithFileOpsFlag(linksGroup.MapDelete("/{id:guid}",
            async (Guid id, RemoveFileLinkHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                await handler.ExecuteAsync(new RemoveFileLinkCommand(id, OwnerId(ctx, users)), ct);
                return Results.NoContent();
            })));

        // GET /api/trash — Sprint 10: the trashed files the actor may see (delete right on the
        // original folder governs visibility). Gated by the FileOps flag.
        WithFileOpsFlag(trash.MapGet("",
            async (ListTrashHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
                Results.Ok(await handler.ExecuteAsync(new ListTrashQuery(OwnerId(ctx, users)), ct)))));

        // GET /api/folders — the current user's root folders (tree top level).
        group.MapGet("", async (ListRootFoldersHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var roots = await handler.ExecuteAsync(new ListRootFoldersQuery(OwnerId(ctx, users)), ct);
                return Results.Ok(roots);
            }));

        // POST /api/folders — create a root (parentId null) or child folder.
        group.MapPost("", async (CreateFolderBody body, CreateFolderHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(
                    new CreateFolderCommand(OwnerId(ctx, users), body.Name, body.ParentId, body.IsPersonal ?? false), ct);
                return Results.Created($"/api/folders/{dto.Id}", dto);
            }));

        // GET /api/folders/{id}/contents — direct child folders + file entries (browse right).
        group.MapGet("/{id:guid}/contents", async (Guid id, BrowseFolderHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var contents = await handler.ExecuteAsync(new BrowseFolderQuery(id, OwnerId(ctx, users)), ct);
                return Results.Ok(contents);
            }));

        // PATCH /api/folders/{id} — rename (write right).
        group.MapPatch("/{id:guid}", async (Guid id, RenameFolderBody body, RenameFolderHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(new RenameFolderCommand(id, body.Name, OwnerId(ctx, users)), ct);
                return Results.Ok(dto);
            }));

        // DELETE /api/folders/{id} — soft-delete the folder and its contents (delete right).
        group.MapDelete("/{id:guid}", async (Guid id, DeleteFolderHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                await handler.ExecuteAsync(new DeleteFolderCommand(id, OwnerId(ctx, users)), ct);
                return Results.NoContent();
            }));

        // GET /api/folders/{id}/access — the folder's explicit grants (browse right).
        group.MapGet("/{id:guid}/access", async (Guid id, GetFolderAccessHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(new GetFolderAccessQuery(id, OwnerId(ctx, users)), ct);
                return Results.Ok(dto);
            }));

        // PUT /api/folders/{id}/access — replace the grant set atomically (folder owner only).
        group.MapPut("/{id:guid}/access", async (Guid id, SetFolderAccessBody body, SetFolderAccessHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                await handler.ExecuteAsync(
                    new SetFolderAccessCommand(id, OwnerId(ctx, users), body.Grants), ct);
                return Results.NoContent();
            }));

        // POST /api/folders/{id}/files — create a file entry (Sprint 8; defaults applied per FR-002).
        group.MapPost("/{id:guid}/files", async (Guid id, CreateFileEntryBody body, CreateFileEntryHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(
                    new CreateFileEntryCommand(id, OwnerId(ctx, users), body.Name, body.Title,
                        body.GroupId, body.CategoryId, body.StatusId), ct);
                return Results.Created($"/api/files/{dto.Id}", dto);
            }));

        // POST /api/folders/{id}/files/import — Sprint 9 drag-drop import: ONE file per request
        // POST /api/folders/{id}/files/from-edit — Sprint 22 US3 (feature 032): save a CLIENT-
        // RENDERED edit master (multipart parts "name", "format" = pcm_wav|bwf, then the streamed
        // "master") as a NEW managed catalog file — the mirror image of Export (029). Same limits
        // and streaming discipline as import; gated by the Editor flag (Principle III).
        WithEditorFlag(group.MapPost("/{id:guid}/files/from-edit",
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
        WithEditorFlag(group.MapPost("/{id:guid}/files/edl",
            async (Guid id, SaveVirtualEdlBody body, AudioMam.Application.Catalog.SaveVirtualEdl.SaveVirtualEdlHandler handler,
                   HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(
                    new AudioMam.Application.Catalog.SaveVirtualEdl.SaveVirtualEdlCommand(
                        id, OwnerId(ctx, users), body.Name, body.Document.GetRawText(), body.ReferencedFileIds),
                    ct);
                return Results.Created($"/api/files/{dto.Id}", dto);
            })));

        // GET /api/files/{id}/edl — Sprint 22 US4: the stored envelope, verbatim (reopen — FR-012).
        WithEditorFlag(files.MapGet("/{id:guid}/edl",
            async (Guid id, AudioMam.Application.Catalog.GetVirtualEdl.GetVirtualEdlHandler handler,
                   HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(
                    new AudioMam.Application.Catalog.GetVirtualEdl.GetVirtualEdlQuery(id, OwnerId(ctx, users)), ct);
                return Results.Text($"{{\"document\":{dto.Document}}}", "application/json");
            })));

        // PUT /api/files/{id}/edl — Sprint 22 US4 (Q8): re-save a reopened virtual EDL IN PLACE
        // (new content version + EdlUpdated history); Save-as-new uses the POST above instead.
        WithEditorFlag(files.MapPut("/{id:guid}/edl",
            async (Guid id, UpdateVirtualEdlBody body, AudioMam.Application.Catalog.UpdateVirtualEdl.UpdateVirtualEdlHandler handler,
                   HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                await handler.ExecuteAsync(
                    new AudioMam.Application.Catalog.UpdateVirtualEdl.UpdateVirtualEdlCommand(
                        id, OwnerId(ctx, users), body.Document.GetRawText(), body.ReferencedFileIds),
                    ct);
                return Results.NoContent();
            })));

        // (multipart part "file"), streamed to staging without buffering; content-based format
        // reading; auto-uniquified name. Additionally gated by the Media flag (Principle III).
        WithMediaFlag(group.MapPost("/{id:guid}/files/import",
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

        // PATCH /api/files/{id} — Sprint 10 rename of the unique name only (write right; the title
        // is not editable here). Gated by the FileOps flag (Principle III).
        WithFileOpsFlag(files.MapPatch("/{id:guid}",
            async (Guid id, RenameFileBody body, RenameFileEntryHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(new RenameFileEntryCommand(id, body.Name, OwnerId(ctx, users)), ct);
                return Results.Ok(dto);
            })));

        // PATCH /api/files/{id}/metadata — Sprint 11 AM form save (write right; whole editable
        // set; the server diffs and appends one history entry per effective save). Gated by the
        // Metadata flag (Principle III).
        WithMetadataFlag(files.MapPatch("/{id:guid}/metadata",
            async (Guid id, UpdateFileMetadataBody body, UpdateFileMetadataHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(new UpdateFileMetadataCommand(
                    id, OwnerId(ctx, users), body.Title, body.GroupId, body.CategoryId,
                    body.Description, body.Author, body.Editor, body.Source,
                    body.LanguageId, body.AirAt, body.Keywords ?? []), ct);
                return Results.Ok(dto);
            })));

        // POST /api/files/{id}/status — Sprint 11 manual status change (write right; free-form
        // over the fixed seeded set; no-op on the current status). Gated by the Metadata flag.
        WithMetadataFlag(files.MapPost("/{id:guid}/status",
            async (Guid id, ChangeFileStatusBody body, ChangeFileStatusHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(
                    new ChangeFileStatusCommand(id, body.StatusId, OwnerId(ctx, users)), ct);
                return Results.Ok(dto);
            })));

        // POST /api/files/{id}/move — Sprint 10 move between folders (write on source AND
        // destination). The flattened response carries `replacedLink` — true when a link to this
        // same file in the destination was auto-replaced (clarified rule).
        WithFileOpsFlag(files.MapPost("/{id:guid}/move",
            async (Guid id, MoveFileBody body, MoveFileEntryHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var result = await handler.ExecuteAsync(
                    new MoveFileEntryCommand(id, body.TargetFolderId, OwnerId(ctx, users)), ct);
                var f = result.File;
                return Results.Ok(new
                {
                    id = f.Id, folderId = f.FolderId, name = f.Name, title = f.Title,
                    ownerId = f.OwnerId, groupId = f.GroupId, categoryId = f.CategoryId,
                    statusId = f.StatusId, media = f.Media, replacedLink = result.ReplacedLink,
                });
            })));

        // POST /api/files/{id}/copy — Sprint 10 copy (full / metadata-only). Read on source +
        // write on destination; the copy takes the initial status and the actor as owner.
        WithFileOpsFlag(files.MapPost("/{id:guid}/copy",
            async (Guid id, CopyFileBody body, CopyFileEntryHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var mode = body.Mode.Equals("metadataOnly", StringComparison.OrdinalIgnoreCase)
                    ? CopyMode.MetadataOnly : CopyMode.Full;
                var dto = await handler.ExecuteAsync(
                    new CopyFileEntryCommand(id, body.TargetFolderId, mode, OwnerId(ctx, users)), ct);
                return Results.Created($"/api/files/{dto.Id}", dto);
            })));

        // POST /api/files/{id}/links — Sprint 10 US5: link the file into another folder (read on
        // source + write on destination). The link resolves the root; refused on same-folder,
        // already-linked, or a shown-name collision.
        WithFileOpsFlag(files.MapPost("/{id:guid}/links",
            async (Guid id, CreateFileLinkBody body, CreateFileLinkHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(new CreateFileLinkCommand(id, body.FolderId, OwnerId(ctx, users)), ct);
                return Results.Created($"/api/links/{dto.Id}", dto);
            })));

        // DELETE /api/files/{id} — Sprint 10 trash (soft-delete; delete right). Refused while the
        // file is a root with live links (clarified constraint).
        WithFileOpsFlag(files.MapDelete("/{id:guid}",
            async (Guid id, bool? confirm, TrashFileEntryHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                // ?confirm=true (feature 032 US4, Q11) acknowledges the virtual-EDL-reference
                // warning; absent + no references ⇒ exactly the pre-032 behavior.
                await handler.ExecuteAsync(new TrashFileEntryCommand(id, OwnerId(ctx, users), confirm ?? false), ct);
                return Results.NoContent();
            })));

        // POST /api/files/{id}/restore — Sprint 10 restore from trash (delete right).
        WithFileOpsFlag(files.MapPost("/{id:guid}/restore",
            async (Guid id, RestoreFileEntryHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(new RestoreFileEntryCommand(id, OwnerId(ctx, users)), ct);
                return Results.Ok(dto);
            })));

        // GET /api/files/{id}/history — Sprint 11 US3: the file's history, newest first (read
        // right; trashed files follow the trash-visibility rule). Gated by the Metadata flag.
        WithMetadataFlag(files.MapGet("/{id:guid}/history",
            async (Guid id, GetFileHistoryHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
                Results.Ok(await handler.ExecuteAsync(new GetFileHistoryQuery(id, OwnerId(ctx, users)), ct)))));

        // GET /api/files/{id} — full file-entry metadata (read right; file owner always allowed).
        files.MapGet("/{id:guid}", async (Guid id, GetFileEntryHandler handler, HttpContext ctx, IUserRepository users, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(new GetFileEntryQuery(id, OwnerId(ctx, users)), ct);
                return Results.Ok(dto);
            }));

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

        // GET /api/categories — the full taxonomy tree (Sprint 8, FR-008).
        categories.MapGet("", async (ListCategoriesHandler handler, HttpContext ctx, CancellationToken ct) =>
            await Guard(ctx, async () => Results.Ok(await handler.ExecuteAsync(ct))));

        // POST /api/categories — create a node (root when parentId omitted).
        categories.MapPost("", async (CreateCategoryBody body, CreateCategoryHandler handler, HttpContext ctx, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                var dto = await handler.ExecuteAsync(new CreateCategoryCommand(body.Name, body.ParentId), ct);
                return Results.Created($"/api/categories/{dto.Id}", dto);
            }));

        // PATCH /api/categories/{id} — rename (system nodes refused).
        categories.MapPatch("/{id:guid}", async (Guid id, RenameCategoryBody body, RenameCategoryHandler handler, HttpContext ctx, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                await handler.ExecuteAsync(new RenameCategoryCommand(id, body.Name), ct);
                return Results.NoContent();
            }));

        // DELETE /api/categories/{id} — refused while in use (FR-010).
        categories.MapDelete("/{id:guid}", async (Guid id, DeleteCategoryHandler handler, HttpContext ctx, CancellationToken ct) =>
            await Guard(ctx, async () =>
            {
                await handler.ExecuteAsync(new DeleteCategoryCommand(id), ct);
                return Results.NoContent();
            }));

        // GET /api/statuses — the fixed, system-defined set (Sprint 8, FR-009).
        statuses.MapGet("", async (ListStatusesHandler handler, HttpContext ctx, CancellationToken ct) =>
            await Guard(ctx, async () => Results.Ok(await handler.ExecuteAsync(ct))));
    }

    /// <summary>Sprint 10 file-operation surface rides the Catalog group but is additionally
    /// hidden while the <c>FileOps</c> flag is off (Principle III) — 404, like absent.</summary>
    private static RouteHandlerBuilder WithFileOpsFlag(RouteHandlerBuilder endpoint)
    {
        endpoint.AddEndpointFilter(async (ctx, next) =>
        {
            var features = ctx.HttpContext.RequestServices.GetRequiredService<IFeatureManager>();
            if (!await features.IsEnabledAsync("FileOps"))
                return Results.NotFound();
            return await next(ctx);
        });
        return endpoint;
    }

    /// <summary>Sprint 11 metadata/status/history surface rides the Catalog group but is
    /// additionally hidden while the <c>Metadata</c> flag is off (Principle III) — 404.</summary>
    private static RouteHandlerBuilder WithMetadataFlag(RouteHandlerBuilder endpoint)
    {
        endpoint.AddEndpointFilter(async (ctx, next) =>
        {
            var features = ctx.HttpContext.RequestServices.GetRequiredService<IFeatureManager>();
            if (!await features.IsEnabledAsync("Metadata"))
                return Results.NotFound();
            return await next(ctx);
        });
        return endpoint;
    }

    /// <summary>Sprint 22 (feature 032) editor-driven catalog writes ride the Catalog group but are
    /// additionally hidden while the <c>Editor</c> flag is off (Principle III) — 404.</summary>
    private static RouteHandlerBuilder WithEditorFlag(RouteHandlerBuilder endpoint)
    {
        endpoint.AddEndpointFilter(async (ctx, next) =>
        {
            var features = ctx.HttpContext.RequestServices.GetRequiredService<IFeatureManager>();
            if (!await features.IsEnabledAsync("Editor"))
                return Results.NotFound();
            return await next(ctx);
        });
        return endpoint;
    }

    /// <summary>Sprint 9 media surface rides the Catalog group but is additionally hidden while
    /// the <c>Media</c> flag is off (Principle III) — 404, indistinguishable from absent.</summary>
    private static RouteHandlerBuilder WithMediaFlag(RouteHandlerBuilder endpoint)
    {
        endpoint.AddEndpointFilter(async (ctx, next) =>
        {
            var features = ctx.HttpContext.RequestServices.GetRequiredService<IFeatureManager>();
            if (!await features.IsEnabledAsync("Media"))
                return Results.NotFound();
            return await next(ctx);
        });
        return endpoint;
    }

    /// <summary>Sprint 12 delivery surface (download / export) — hidden while the <c>Delivery</c>
    /// flag is off (Principle III), 404 and indistinguishable from absent.</summary>
    private static RouteHandlerBuilder WithDeliveryFlag(RouteHandlerBuilder endpoint)
    {
        endpoint.AddEndpointFilter(async (ctx, next) =>
        {
            var features = ctx.HttpContext.RequestServices.GetRequiredService<IFeatureManager>();
            if (!await features.IsEnabledAsync("Delivery"))
                return Results.NotFound();
            return await next(ctx);
        });
        return endpoint;
    }

    /// <summary>Sprint 13 search surface rides the Catalog group but is additionally hidden while
    /// the <c>Search</c> flag is off (Principle III) — 404, indistinguishable from absent.</summary>
    private static RouteHandlerBuilder WithSearchFlag(RouteHandlerBuilder endpoint)
    {
        endpoint.AddEndpointFilter(async (ctx, next) =>
        {
            var features = ctx.HttpContext.RequestServices.GetRequiredService<IFeatureManager>();
            if (!await features.IsEnabledAsync("Search"))
                return Results.NotFound();
            return await next(ctx);
        });
        return endpoint;
    }

    // --- Sprint 14 (feature 022): advanced-search query-parameter parsing (non-fatal, FR-003/FR-006) ---

    private static SearchDateField? ParseDateField(string? value) => value?.ToLowerInvariant() switch
    {
        "import" => SearchDateField.Import,
        "air" => SearchDateField.Air,
        _ => null,   // unknown/absent ⇒ no date field (any date bounds are then dropped by Create)
    };

    private static SearchSortField ParseSortField(string? value) => value?.ToLowerInvariant() switch
    {
        "name" => SearchSortField.Name,
        "title" => SearchSortField.Title,
        "importdate" => SearchSortField.ImportDate,
        "airdate" => SearchSortField.AirDate,
        "duration" => SearchSortField.Duration,
        "format" => SearchSortField.Format,
        "status" => SearchSortField.Status,
        _ => SearchSortField.Relevance,   // unknown/absent ⇒ Sprint 13 relevance ordering
    };

    private static SearchSortDirection ParseSortDirection(string? value) =>
        string.Equals(value, "desc", StringComparison.OrdinalIgnoreCase)
            ? SearchSortDirection.Desc : SearchSortDirection.Asc;

    /// <summary>Whole seconds on the wire → milliseconds for the domain (T016 unit boundary).</summary>
    private static long? ToMilliseconds(long? seconds) => seconds is { } s ? s * 1000 : null;

    private static RouteGroupBuilder WithCatalogFlag(RouteGroupBuilder group)
    {
        group.AddEndpointFilter(async (ctx, next) =>
        {
            var features = ctx.HttpContext.RequestServices.GetRequiredService<IFeatureManager>();
            if (!await features.IsEnabledAsync("Catalog"))
                return Results.NotFound();
            return await next(ctx);
        });
        return group;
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
