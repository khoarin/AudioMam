using AudioMam.Domain.Sample;
using AudioMam.Domain.SharedKernel;

namespace AudioMam.Application.Sample;

/// <summary>
/// Application use case: the trivial non-audio sample operation that proves the end-to-end
/// plumbing (interface -> service -> stub storage). Returns a fixed value.
/// </summary>
public sealed class RunSampleOperationUseCase
{
    private readonly TimeProvider _time;

    public RunSampleOperationUseCase(TimeProvider time) => _time = time;

    public SampleOperationResult Execute(CorrelationId correlationId)
        => new("pong", _time.GetUtcNow(), correlationId);
}
