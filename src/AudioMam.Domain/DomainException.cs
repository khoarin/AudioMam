namespace AudioMam.Domain;

/// <summary>Raised when a domain invariant is violated. Signals a broken business rule,
/// distinct from framework/argument errors.</summary>
public sealed class DomainException : Exception
{
    public DomainException(string message) : base(message)
    {
    }
}
