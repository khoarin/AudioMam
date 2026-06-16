namespace AudioMam.Domain.SharedKernel;

/// <summary>Value object correlating a request with its log entries.</summary>
public readonly record struct CorrelationId(string Value)
{
    public static CorrelationId New() => new(Guid.NewGuid().ToString("N"));

    public override string ToString() => Value;
}
