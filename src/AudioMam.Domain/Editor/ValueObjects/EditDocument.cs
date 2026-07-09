using System.Text;
using System.Text.Json;

namespace AudioMam.Domain.Editor.ValueObjects;

/// <summary>
/// The client-owned EDL envelope a saved edit stores (Sprint 15, feature 023). Like the workspace
/// snapshot and search definition, the domain treats it as an opaque JSON document: it guarantees only
/// that the payload is well-formed JSON within a size cap. The front-end engine owns the envelope shape
/// (tracks / segments / sample-accurate frames) and all segment invariants; the server never parses it
/// to persist an edit (research §3). Cap is generous headroom for a handful of segments.
/// </summary>
public sealed record EditDocument
{
    /// <summary>Upper bound on the UTF-8 payload — a hygiene cap far above any real edit (~32 KB).</summary>
    public const int MaxBytes = 32 * 1024;

    public string Json { get; }

    private EditDocument(string json) => Json = json;

    public static EditDocument Create(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
            throw new DomainException("Edit document is required.");

        if (Encoding.UTF8.GetByteCount(raw) > MaxBytes)
            throw new DomainException($"Edit document may not exceed {MaxBytes / 1024} KB.");

        try
        {
            using var _ = JsonDocument.Parse(raw);
        }
        catch (JsonException)
        {
            throw new DomainException("Edit document must be well-formed JSON.");
        }

        return new EditDocument(raw);
    }
}
