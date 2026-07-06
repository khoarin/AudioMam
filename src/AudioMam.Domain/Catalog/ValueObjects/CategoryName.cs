using System.Text;

namespace AudioMam.Domain.Catalog.ValueObjects;

/// <summary>A validated, Unicode-NFC-normalized category label. Sibling uniqueness is
/// case-insensitive and Unicode-normalized (FR-008) via <see cref="ComparisonKey"/> —
/// the same rule the folder tree uses.</summary>
public sealed record CategoryName
{
    public const int MaxLength = 255;

    public string Value { get; }

    private CategoryName(string value) => Value = value;

    public static CategoryName Create(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
            throw new DomainException("Category name is required.");

        var normalized = raw.Trim().Normalize(NormalizationForm.FormC);
        if (normalized.Length > MaxLength)
            throw new DomainException($"Category name may not exceed {MaxLength} characters.");

        return new CategoryName(normalized);
    }

    /// <summary>Case-insensitive, NFC-normalized key used to enforce sibling uniqueness (FR-008).</summary>
    public string ComparisonKey => Value.ToLowerInvariant();

    public override string ToString() => Value;
}
