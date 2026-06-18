namespace AudioMam.Domain.Identity;

/// <summary>Stable identity of a user/owner. Wraps a Guid (no primitive obsession, §IV).</summary>
public readonly record struct UserId(Guid Value)
{
    public static UserId New() => new(Guid.NewGuid());
}
