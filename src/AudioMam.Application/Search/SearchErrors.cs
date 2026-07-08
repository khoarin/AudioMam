namespace AudioMam.Application.Search;

/// <summary>Expected application failure: the requested search profile does not exist (Sprint 14, FR-014).</summary>
public sealed class ProfileNotFoundException(Guid profileId)
    : Exception($"Search profile '{profileId}' was not found.")
{
    public Guid ProfileId { get; } = profileId;
}

/// <summary>Expected application failure: a rename collides with a DIFFERENT profile of the same owner
/// (FR-013 — saving under an existing name upserts, but renaming onto another name is a conflict).</summary>
public sealed class DuplicateProfileNameException(string name)
    : Exception($"A different profile already uses the name '{name}'.")
{
    public string Name { get; } = name;
}

/// <summary>Expected application failure: the per-user profile cap has been reached (FR-015).</summary>
public sealed class ProfileLimitReachedException(int max)
    : Exception($"The maximum of {max} saved profiles has been reached.")
{
    public int Max { get; } = max;
}
