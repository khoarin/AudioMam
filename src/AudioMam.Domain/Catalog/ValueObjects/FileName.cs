using System.Text;

namespace AudioMam.Domain.Catalog.ValueObjects;

/// <summary>
/// A validated, Unicode-NFC-normalized file-entry name. Uniqueness within a folder is
/// case-insensitive and Unicode-normalized among live entries (FR-003) via <see cref="ComparisonKey"/>;
/// the repository/DB boundary re-checks it (partial unique index), like folder sibling names.
/// </summary>
public sealed record FileName
{
    public const int MaxLength = 255;

    public string Value { get; }

    private FileName(string value) => Value = value;

    public static FileName Create(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
            throw new DomainException("File name is required.");

        var normalized = raw.Trim().Normalize(NormalizationForm.FormC);
        if (normalized.Length > MaxLength)
            throw new DomainException($"File name may not exceed {MaxLength} characters.");

        return new FileName(normalized);
    }

    /// <summary>Case-insensitive, NFC-normalized key used to enforce folder-scoped uniqueness (FR-003).</summary>
    public string ComparisonKey => Value.ToLowerInvariant();

    public override string ToString() => Value;
}
