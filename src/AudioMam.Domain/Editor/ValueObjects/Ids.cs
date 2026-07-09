namespace AudioMam.Domain.Editor.ValueObjects;

/// <summary>Strongly-typed identity for a saved edit / EDL document (Sprint 15, feature 023).</summary>
public readonly record struct EditId(Guid Value)
{
    public static EditId New() => new(Guid.NewGuid());
}
