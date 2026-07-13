using System.Text;
using System.Text.Json;

namespace AudioMam.Domain.Catalog.ValueObjects;

/// <summary>
/// The client-owned EDL envelope a VIRTUAL catalog file stores (Sprint 22, feature 032, US4).
/// Deliberately mirrors the Editor context's <c>EditDocument</c> rules (well-formed JSON, 32 KB
/// cap) WITHOUT sharing the type — bounded contexts do not take dependencies on each other's
/// internals (plan Complexity Tracking). The server never parses the envelope; the front-end
/// engine owns its shape and every invariant.
/// </summary>
public sealed record EdlDocument
{
    /// <summary>Upper bound on the UTF-8 payload — the same hygiene cap as a saved edit (~32 KB).</summary>
    public const int MaxBytes = 32 * 1024;

    public string Json { get; }

    private EdlDocument(string json) => Json = json;

    public static EdlDocument Create(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
            throw new DomainException("EDL document is required.");

        if (Encoding.UTF8.GetByteCount(raw) > MaxBytes)
            throw new DomainException($"EDL document may not exceed {MaxBytes / 1024} KB.");

        try
        {
            using var _ = JsonDocument.Parse(raw);
        }
        catch (JsonException)
        {
            throw new DomainException("EDL document must be well-formed JSON.");
        }

        return new EdlDocument(raw);
    }
}
