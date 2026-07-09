using AudioMam.Application.Abstractions;
using AudioMam.Application.Editor.Mapping;
using AudioMam.Domain.Editor;
using AudioMam.Domain.Editor.Ports;
using AudioMam.Domain.Editor.ValueObjects;
using AudioMam.Domain.Identity;

namespace AudioMam.Application.Editor.SaveEdit;

public sealed record SaveEditCommand(Guid OwnerId, string Name, string DocumentJson);

/// <summary>
/// Save the current EDL as a named edit (Sprint 15, feature 023 FR-012). The name is unique per owner:
/// saving under an existing name UPSERTS — the matched edit's document is replaced in place rather than
/// creating a duplicate. A brand-new name creates an edit, subject to the per-user cap.
/// </summary>
public sealed class SaveEditHandler(IEditRepository edits, IUnitOfWork uow, TimeProvider clock)
{
    public async Task<EditDto> ExecuteAsync(SaveEditCommand cmd, CancellationToken ct)
    {
        var name = EditName.Create(cmd.Name);
        var document = EditDocument.Create(cmd.DocumentJson);
        var owner = new UserId(cmd.OwnerId);
        var now = clock.GetUtcNow();

        var existing = await edits.FindByNameAsync(owner, name.ComparisonKey, ct);
        if (existing is not null)
        {
            existing.ReplaceDocument(document, now);
            await edits.UpdateAsync(existing, ct);
            await uow.SaveChangesAsync(ct);
            return existing.ToDto();
        }

        if (await edits.CountAsync(owner, ct) >= Edit.MaxPerUser)
            throw new EditLimitReachedException(Edit.MaxPerUser);

        var edit = Edit.Create(name, owner, document, now);
        await edits.AddAsync(edit, ct);
        await uow.SaveChangesAsync(ct);
        return edit.ToDto();
    }
}
