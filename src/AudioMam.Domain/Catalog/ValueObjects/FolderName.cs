using System.Text;

namespace AudioMam.Domain.Catalog.ValueObjects;

/// <summary>
/// A validated, Unicode-NFC-normalized folder name. Uniqueness within a parent is
/// case-insensitive and Unicode-normalized (FR-006) via <see cref="ComparisonKey"/>.
/// </summary>
public sealed record FolderName
{
    public const int MaxLength = 255;

    public string Value { get; }

    private FolderName(string value) => Value = value;

    public static FolderName Create(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
            throw new DomainException("Folder name is required.");

        var normalized = raw.Trim().Normalize(NormalizationForm.FormC);
        if (normalized.Length > MaxLength)
            throw new DomainException($"Folder name may not exceed {MaxLength} characters.");

        return new FolderName(normalized);
    }

    /// <summary>Case-insensitive, NFC-normalized key used to enforce uniqueness within a parent.</summary>
    public string ComparisonKey => Value.ToLowerInvariant();

    public override string ToString() => Value;
}
