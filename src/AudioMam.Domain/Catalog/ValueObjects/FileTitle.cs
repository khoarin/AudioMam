using System.Text;

namespace AudioMam.Domain.Catalog.ValueObjects;

/// <summary>An optional, free-form descriptive title (FR-002). Titles may duplicate — only the
/// file name carries the folder-scoped uniqueness rule.</summary>
public sealed record FileTitle
{
    public const int MaxLength = 255;

    public string Value { get; }

    private FileTitle(string value) => Value = value;

    /// <summary>Null/whitespace input means "no title" (null), not an error — the field is optional.</summary>
    public static FileTitle? Create(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
            return null;

        var normalized = raw.Trim().Normalize(NormalizationForm.FormC);
        if (normalized.Length > MaxLength)
            throw new DomainException($"File title may not exceed {MaxLength} characters.");

        return new FileTitle(normalized);
    }

    public override string ToString() => Value;
}
