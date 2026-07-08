using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog.Mapping;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.UpdateFileMetadata;

public sealed record UpdateFileMetadataCommand(
    Guid FileId,
    Guid ActorId,
    string? Title,
    Guid GroupId,
    Guid CategoryId,
    string? Description,
    string? Author,
    string? Editor,
    string? Source,
    Guid? LanguageId,
    DateTimeOffset? AirAt,
    IReadOnlyList<string> Keywords);

/// <summary>
/// Saves the AM form (feature 018 US1, FR-002..FR-004): the whole editable field set in one
/// transaction. Requires the write right on the file's folder (owner always allowed); trashed
/// files are immutable (FR-011); group / category / language references must resolve. The
/// handler loads the current record, computes the per-field diff server-side, and appends ONE
/// <c>metadataEdited</c> history entry carrying previous → new for the fields that actually
/// changed (FR-008, research §6) — saving identical values is a no-op that records nothing.
/// Last write wins; every effective save is audited (clarified concurrency rule).
/// </summary>
public sealed class UpdateFileMetadataHandler(
    IFileEntryRepository files,
    IFolderRepository folders,
    IFolderAccessEvaluator access,
    IReferenceDataReader references,
    ILanguageReader languages,
    IFileHistoryRepository history,
    IUnitOfWork uow,
    TimeProvider clock)
{
    public async Task<FileDto> ExecuteAsync(UpdateFileMetadataCommand cmd, CancellationToken ct)
    {
        var file = await files.GetIncludingDeletedAsync(new FileId(cmd.FileId), ct)
                   ?? throw new FileEntryNotFoundException(cmd.FileId);

        var actor = new UserId(cmd.ActorId);
        if (actor != file.OwnerId)
        {
            var folder = await folders.GetAsync(file.FolderId, ct)
                         ?? throw new FileEntryNotFoundException(cmd.FileId);
            var rights = await access.GetEffectiveRightsAsync(actor, folder, ct);
            if (!rights.Contains(AccessRight.Browse))
                throw new FileEntryNotFoundException(cmd.FileId);
            if (!rights.Contains(AccessRight.Write))
                throw new AccessDeniedException(folder.Id.Value);
        }

        if (file.IsDeleted)
            throw new FileTrashedException(cmd.FileId);

        var group = new GroupId(cmd.GroupId);
        if (!await references.GroupExistsAsync(group, ct))
            throw new UnknownReferenceException("group", cmd.GroupId);
        var category = new CategoryId(cmd.CategoryId);
        if (!await references.CategoryExistsAsync(category, ct))
            throw new UnknownReferenceException("category", cmd.CategoryId);
        LanguageId? language = cmd.LanguageId is { } lang ? new LanguageId(lang) : null;
        if (language is { } l && !await languages.ExistsAsync(l, ct))
            throw new UnknownReferenceException("language", l.Value);

        var title = FileTitle.Create(cmd.Title);
        var description = MetadataText.Create(cmd.Description, "Description", MetadataText.DescriptionMaxLength);
        var author = MetadataText.Create(cmd.Author, "Author", MetadataText.ShortMaxLength);
        var editor = MetadataText.Create(cmd.Editor, "Editor", MetadataText.ShortMaxLength);
        var source = MetadataText.Create(cmd.Source, "Source", MetadataText.ShortMaxLength);
        AirTime? airAt = cmd.AirAt is { } air ? AirTime.Create(air) : null;
        var keywords = cmd.Keywords.Select(Keyword.Create).ToArray();

        var changes = Diff(file, title, group, category, description, author, editor, source,
            language, airAt, keywords);
        if (changes.Count == 0)
            return file.ToDto();

        file.UpdateMetadata(title, group, category, description, author, editor, source,
            language, airAt, keywords);

        await files.UpdateMetadataAsync(file, ct);
        await history.AppendAsync(
            FileHistoryEntry.MetadataEdited(file.Id, actor, clock.GetUtcNow(), changes), ct);
        await uow.SaveChangesAsync(ct);

        return file.ToDto();
    }

    /// <summary>The per-field previous → new comparison against the loaded record — computed
    /// server-side so the history is trustworthy regardless of client behavior (research §6).</summary>
    private static List<FieldChange> Diff(
        FileEntry file, FileTitle? title, GroupId group, CategoryId category,
        MetadataText? description, MetadataText? author, MetadataText? editor, MetadataText? source,
        LanguageId? language, AirTime? airAt, IReadOnlyList<Keyword> keywords)
    {
        var changes = new List<FieldChange>();
        void Text(string field, string? previous, string? next)
        {
            if (!string.Equals(previous, next, StringComparison.Ordinal))
                changes.Add(new FieldChange(field, previous, next));
        }

        Text("title", file.Title?.Value, title?.Value);
        if (file.GroupId != group)
            changes.Add(new FieldChange("groupId", file.GroupId.Value, group.Value));
        if (file.CategoryId != category)
            changes.Add(new FieldChange("categoryId", file.CategoryId.Value, category.Value));
        Text("description", file.Description?.Value, description?.Value);
        Text("author", file.Author?.Value, author?.Value);
        Text("editor", file.Editor?.Value, editor?.Value);
        Text("source", file.Source?.Value, source?.Value);
        if (file.LanguageId != language)
            changes.Add(new FieldChange("languageId", file.LanguageId?.Value, language?.Value));
        if (file.AirAt != airAt)
            changes.Add(new FieldChange("airAt", file.AirAt?.Value, airAt?.Value));

        var previousKeywords = file.Keywords.Select(k => k.Value).ToArray();
        var nextKeywords = keywords.Select(k => k.Value).ToArray();
        if (!previousKeywords.SequenceEqual(nextKeywords, StringComparer.Ordinal))
            changes.Add(new FieldChange("keywords", previousKeywords, nextKeywords));

        return changes;
    }
}
