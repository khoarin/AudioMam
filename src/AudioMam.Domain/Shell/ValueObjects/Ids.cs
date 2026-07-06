namespace AudioMam.Domain.Shell.ValueObjects;

// Typed identifiers for the Shell context — value equality, no primitive obsession (§IV).

public readonly record struct WorkspaceId(Guid Value)
{
    public static WorkspaceId New() => new(Guid.NewGuid());
}
