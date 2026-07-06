namespace AudioMam.Domain.Identity;

/// <summary>Typed identity of a user group — the owning context is Identity (like <see cref="UserId"/>);
/// Catalog references groups by this id only (§III/§IV).</summary>
public readonly record struct GroupId(Guid Value)
{
    public static GroupId New() => new(Guid.NewGuid());
}
