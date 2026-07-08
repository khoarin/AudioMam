namespace AudioMam.Domain.Search.ValueObjects;

/// <summary>Strongly-typed identity for a saved search profile (Sprint 14, feature 022).</summary>
public readonly record struct SearchProfileId(Guid Value)
{
    public static SearchProfileId New() => new(Guid.NewGuid());
}
