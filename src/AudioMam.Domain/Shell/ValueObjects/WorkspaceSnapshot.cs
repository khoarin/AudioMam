using System.Text;
using System.Text.Json;

namespace AudioMam.Domain.Shell.ValueObjects;

/// <summary>
/// The client-owned layout snapshot envelope, kept opaque to the server: the domain guarantees
/// only that it is well-formed JSON within the size cap (FR-001/FR-010). Layout semantics —
/// dock geometry, toolbar, versioning — belong to the Web client, which owns the envelope format.
/// </summary>
public sealed record WorkspaceSnapshot
{
    /// <summary>Upper bound on the UTF-8 payload — a hygiene cap far above any real dock layout (~2–10 KB).</summary>
    public const int MaxBytes = 256 * 1024;

    public string Json { get; }

    private WorkspaceSnapshot(string json) => Json = json;

    public static WorkspaceSnapshot Create(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
            throw new DomainException("Workspace snapshot is required.");

        if (Encoding.UTF8.GetByteCount(raw) > MaxBytes)
            throw new DomainException($"Workspace snapshot may not exceed {MaxBytes / 1024} KB (256 KB).");

        try
        {
            using var _ = JsonDocument.Parse(raw);
        }
        catch (JsonException)
        {
            throw new DomainException("Workspace snapshot must be well-formed JSON.");
        }

        return new WorkspaceSnapshot(raw);
    }
}
