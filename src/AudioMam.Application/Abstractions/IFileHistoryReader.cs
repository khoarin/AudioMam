using AudioMam.Application.Catalog;

namespace AudioMam.Application.Abstractions;

/// <summary>
/// Read-side port (CQRS read model) for a file's history (feature 018 US3): the entries newest
/// first with the acting user's name resolved — a flat projection joining identity, bypassing
/// the write-side aggregate like the other readers.
/// </summary>
public interface IFileHistoryReader
{
    Task<IReadOnlyList<FileHistoryEntryDto>> ListAsync(Guid fileId, CancellationToken ct);
}
