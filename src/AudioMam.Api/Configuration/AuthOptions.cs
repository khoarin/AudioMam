namespace AudioMam.Api.Configuration;

/// <summary>Bound from the "Auth" configuration section (hardcoded credential for Sprint 0).</summary>
public sealed class AuthOptions
{
    public const string SectionName = "Auth";

    public string Username { get; set; } = string.Empty;

    public string Password { get; set; } = string.Empty;
}
