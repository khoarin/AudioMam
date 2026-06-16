using AudioMam.Domain.SharedKernel;

namespace AudioMam.Domain.Sample;

/// <summary>
/// Value object: the result of the trivial non-audio sample operation — the Sprint 0 acceptance
/// signal. Audio handling begins in Sprint 1.
/// </summary>
public sealed record SampleOperationResult(string Value, DateTimeOffset GeneratedAt, CorrelationId CorrelationId);
