using System.Text;

namespace AudioMam.Domain.Catalog.ValueObjects;

/// <summary>
/// An optional free-form AM descriptive value (feature 018 FR-002): description, author, editor,
/// or source. Trimmed and NFC-normalized like every catalog text; the per-field bound and the
/// field's display name are supplied by the caller so the validation message names the field.
/// Bounds are the plan's defaults (data-model §1) pending the item-12 document check (T040).
/// </summary>
public sealed record MetadataText
{
    public const int ShortMaxLength = 200;
    public const int DescriptionMaxLength = 2000;

    public string Value { get; }

    private MetadataText(string value) => Value = value;

    /// <summary>Null/whitespace input means "no value" (null), not an error — every AM text field
    /// is optional.</summary>
    public static MetadataText? Create(string? raw, string field, int maxLength)
    {
        if (string.IsNullOrWhiteSpace(raw))
            return null;

        var normalized = raw.Trim().Normalize(NormalizationForm.FormC);
        if (normalized.Length > maxLength)
            throw new DomainException($"{field} may not exceed {maxLength} characters.");

        return new MetadataText(normalized);
    }

    public override string ToString() => Value;
}

/// <summary>
/// One discrete keyword tag (feature 018 FR-002, clarified: a list of terms, not free text).
/// Uniqueness within a file is case-insensitive and NFC-normalized via <see cref="ComparisonKey"/> —
/// the same convention as <see cref="FileName"/> — re-checked by the file_keywords primary key.
/// </summary>
public sealed record Keyword
{
    public const int MaxLength = 100;

    public string Value { get; }

    private Keyword(string value) => Value = value;

    public static Keyword Create(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
            throw new DomainException("Keyword is required.");

        var normalized = raw.Trim().Normalize(NormalizationForm.FormC);
        if (normalized.Length > MaxLength)
            throw new DomainException($"Keyword may not exceed {MaxLength} characters.");

        return new Keyword(normalized);
    }

    /// <summary>Case-insensitive, NFC-normalized key enforcing per-file tag uniqueness.</summary>
    public string ComparisonKey => Value.ToLowerInvariant();

    public override string ToString() => Value;
}

/// <summary>The exact air/broadcast moment (feature 018, clarified: date + time). Stored UTC;
/// clients render the user's local time.</summary>
public readonly record struct AirTime
{
    public DateTimeOffset Value { get; }

    private AirTime(DateTimeOffset value) => Value = value;

    public static AirTime Create(DateTimeOffset value) => new(value.ToUniversalTime());
}
