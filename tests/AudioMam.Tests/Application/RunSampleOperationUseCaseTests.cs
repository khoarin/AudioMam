using AudioMam.Application.Sample;
using AudioMam.Domain.SharedKernel;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Application;

public class RunSampleOperationUseCaseTests
{
    private sealed class FixedTimeProvider(DateTimeOffset now) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => now;
    }

    [Fact]
    public void Returns_a_valid_result_with_the_supplied_correlation_id_and_clock()
    {
        var now = new DateTimeOffset(2026, 1, 1, 0, 0, 0, TimeSpan.Zero);
        var useCase = new RunSampleOperationUseCase(new FixedTimeProvider(now));
        var correlationId = new CorrelationId("corr-1");

        var result = useCase.Execute(correlationId);

        result.Value.Should().Be("pong");
        result.GeneratedAt.Should().Be(now);
        result.CorrelationId.Should().Be(correlationId);
    }
}
