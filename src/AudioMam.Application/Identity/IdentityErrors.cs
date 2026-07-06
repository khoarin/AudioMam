namespace AudioMam.Application.Identity;

/// <summary>Expected application failure: the requested group does not exist.</summary>
public sealed class GroupNotFoundException(Guid groupId)
    : Exception($"Group '{groupId}' was not found.")
{
    public Guid GroupId { get; } = groupId;
}

/// <summary>Expected application failure: a group already uses this name (FR-007).</summary>
public sealed class DuplicateGroupNameException(string name)
    : Exception($"A group named '{name}' already exists.")
{
    public string Name { get; } = name;
}

/// <summary>Expected application failure: the referenced user does not exist in the identity store.</summary>
public sealed class UserNotFoundException(Guid userId)
    : Exception($"User '{userId}' was not found.")
{
    public Guid UserId { get; } = userId;
}
