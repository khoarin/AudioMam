namespace AudioMam.Application.Editor;

/// <summary>Expected application failure: the requested edit does not exist (Sprint 15, FR-013/FR-014).</summary>
public sealed class EditNotFoundException(Guid editId)
    : Exception($"Edit '{editId}' was not found.")
{
    public Guid EditId { get; } = editId;
}

/// <summary>Expected application failure: a rename collides with a DIFFERENT edit of the same owner
/// (FR-012 — saving under an existing name upserts, but renaming onto another name is a conflict).</summary>
public sealed class DuplicateEditNameException(string name)
    : Exception($"A different edit already uses the name '{name}'.")
{
    public string Name { get; } = name;
}

/// <summary>Expected application failure: the per-user edit cap has been reached.</summary>
public sealed class EditLimitReachedException(int max)
    : Exception($"The maximum of {max} saved edits has been reached.")
{
    public int Max { get; } = max;
}

/// <summary>Expected application failure: the edit asset does not exist or is owned by someone
/// else (Sprint 22 US2 — assets are private to the editing user; foreign ids read as missing).</summary>
public sealed class EditAssetNotFoundException(Guid assetId)
    : Exception($"Edit asset '{assetId}' was not found.")
{
    public Guid AssetId { get; } = assetId;
}
