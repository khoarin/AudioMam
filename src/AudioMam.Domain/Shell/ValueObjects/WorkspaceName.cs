using System.Text;

namespace AudioMam.Domain.Shell.ValueObjects;

/// <summary>
/// A validated, Unicode-NFC-normalized workspace name. Uniqueness per owner is case-insensitive
/// and Unicode-normalized (FR-003) via <see cref="ComparisonKey"/>.
/// </summary>
public sealed record WorkspaceName
{
    public const int MaxLength = 60;

    public string Value { get; }

    private WorkspaceName(string value) => Value = value;

    public static WorkspaceName Create(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
            throw new DomainException("Workspace name is required.");

        var normalized = raw.Trim().Normalize(NormalizationForm.FormC);
        if (normalized.Length > MaxLength)
            throw new DomainException($"Workspace name may not exceed {MaxLength} characters.");

        return new WorkspaceName(normalized);
    }

    /// <summary>Case-insensitive, NFC-normalized key used to enforce per-owner uniqueness.</summary>
    public string ComparisonKey => Value.ToLowerInvariant();

    public override string ToString() => Value;
}
