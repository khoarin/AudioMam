using AudioMam.Application.Abstractions;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Catalog.OpenMediaStream;

public sealed record OpenMediaStreamQuery(Guid FileId, Guid ActorId);

/// <summary>The opened blob plus what the HTTP layer needs to serve it (Range-capable).</summary>
public sealed record MediaStreamDto(Stream Content, long Length, string ContentType);

/// <summary>
/// Sprint 9 preview streaming (FR-015): resolves the live entry (soft-deleted ⇒ not found),
/// enforces the read right through the containing folder's policy — denials answer with the
/// not-found shape so nothing leaks (FR-005) — and opens the stored ORIGINAL bytes. Entries
/// without media (named empty files) report <see cref="NoMediaException"/> so the client can
/// show "no audio" instead of an obscure failure (FR-016).
/// </summary>
public sealed class OpenMediaStreamHandler(
    IFileEntryRepository files,
    IFolderRepository folders,
    IFolderAccessEvaluator access,
    IMediaStore mediaStore)
{
    public async Task<MediaStreamDto> ExecuteAsync(OpenMediaStreamQuery query, CancellationToken ct)
    {
        var entry = await files.GetAsync(new FileId(query.FileId), ct)
                    ?? throw new FileEntryNotFoundException(query.FileId);

        var folder = await folders.GetAsync(entry.FolderId, ct)
                     ?? throw new FileEntryNotFoundException(query.FileId);

        var actor = new UserId(query.ActorId);
        if (actor != entry.OwnerId)
        {
            var rights = await access.GetEffectiveRightsAsync(actor, folder, ct);
            if (!rights.Contains(AccessRight.Read))
                throw new FileEntryNotFoundException(query.FileId);
        }

        if (entry.Media is null)
            throw new NoMediaException(query.FileId);

        var blob = await mediaStore.OpenReadAsync(entry.Id, ct)
                   ?? throw new NoMediaException(query.FileId);

        var contentType = entry.Media.Format == MediaFormat.Mpeg1Layer2 ? "audio/mpeg" : "audio/wav";
        return new MediaStreamDto(blob.Content, blob.Length, contentType);
    }
}
