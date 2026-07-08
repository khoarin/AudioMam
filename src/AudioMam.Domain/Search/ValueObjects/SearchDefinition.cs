using System.Text;
using System.Text.Json;

namespace AudioMam.Domain.Search.ValueObjects;

/// <summary>
/// A re-runnable search definition (Sprint 14, feature 022): the query text, filters, sort, and column
/// selection a profile or history entry stores — NOT a frozen result set (FR-013, research §2). Kept as
/// an opaque, client-owned JSON envelope like the workspace snapshot: the domain guarantees only that it
/// is well-formed JSON within the size cap. The Web client owns the envelope format and re-applies it
/// into the search popup, so the server never has to parse the query to re-run it (research §8).
/// </summary>
public sealed record SearchDefinition
{
    /// <summary>Upper bound on the UTF-8 payload — a hygiene cap far above any real definition (~1 KB).</summary>
    public const int MaxBytes = 8 * 1024;

    public string Json { get; }

    private SearchDefinition(string json) => Json = json;

    public static SearchDefinition Create(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
            throw new DomainException("Search definition is required.");

        if (Encoding.UTF8.GetByteCount(raw) > MaxBytes)
            throw new DomainException($"Search definition may not exceed {MaxBytes / 1024} KB.");

        try
        {
            using var _ = JsonDocument.Parse(raw);
        }
        catch (JsonException)
        {
            throw new DomainException("Search definition must be well-formed JSON.");
        }

        return new SearchDefinition(raw);
    }
}
