using System.Text;

namespace AudioMam.Domain.Search.ValueObjects;

/// <summary>
/// A validated, Unicode-NFC-normalized search-profile name (Sprint 14, feature 022). Uniqueness per
/// owner is case-insensitive and Unicode-normalized (FR-013) via <see cref="ComparisonKey"/> — saving
/// under an existing name upserts. Mirrors the workspace name value object.
/// </summary>
public sealed record ProfileName
{
    public const int MaxLength = 60;

    public string Value { get; }

    private ProfileName(string value) => Value = value;

    public static ProfileName Create(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
            throw new DomainException("Profile name is required.");

        var normalized = raw.Trim().Normalize(NormalizationForm.FormC);
        if (normalized.Length > MaxLength)
            throw new DomainException($"Profile name may not exceed {MaxLength} characters.");

        return new ProfileName(normalized);
    }

    /// <summary>Case-insensitive, NFC-normalized key used to enforce per-owner uniqueness (FR-013).</summary>
    public string ComparisonKey => Value.ToLowerInvariant();

    public override string ToString() => Value;
}
