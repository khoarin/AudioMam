using System.Text;

namespace AudioMam.Domain.Identity;

/// <summary>A validated, Unicode-NFC-normalized group name; unique among groups via the
/// case-insensitive <see cref="ComparisonKey"/> (FR-007).</summary>
public sealed record GroupName
{
    public const int MaxLength = 255;

    public string Value { get; }

    private GroupName(string value) => Value = value;

    public static GroupName Create(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
            throw new DomainException("Group name is required.");

        var normalized = raw.Trim().Normalize(NormalizationForm.FormC);
        if (normalized.Length > MaxLength)
            throw new DomainException($"Group name may not exceed {MaxLength} characters.");

        return new GroupName(normalized);
    }

    /// <summary>Case-insensitive, NFC-normalized uniqueness key.</summary>
    public string ComparisonKey => Value.ToLowerInvariant();

    public override string ToString() => Value;
}
