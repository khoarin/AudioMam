using System.Text;

namespace AudioMam.Domain.Editor.ValueObjects;

/// <summary>
/// A validated, Unicode-NFC-normalized edit name (Sprint 15, feature 023). Uniqueness per owner is
/// case-insensitive and Unicode-normalized (FR-012) via <see cref="ComparisonKey"/> — saving under an
/// existing name upserts. Mirrors the workspace / search-profile name value objects (max 80 chars,
/// generous headroom over a profile name for descriptive edit titles).
/// </summary>
public sealed record EditName
{
    public const int MaxLength = 80;

    public string Value { get; }

    private EditName(string value) => Value = value;

    public static EditName Create(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
            throw new DomainException("Edit name is required.");

        var normalized = raw.Trim().Normalize(NormalizationForm.FormC);
        if (normalized.Length > MaxLength)
            throw new DomainException($"Edit name may not exceed {MaxLength} characters.");

        return new EditName(normalized);
    }

    /// <summary>Case-insensitive, NFC-normalized key used to enforce per-owner uniqueness (FR-012).</summary>
    public string ComparisonKey => Value.ToLowerInvariant();

    public override string ToString() => Value;
}
