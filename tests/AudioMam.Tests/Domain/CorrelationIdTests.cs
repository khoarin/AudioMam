using AudioMam.Domain.SharedKernel;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Domain;

public class CorrelationIdTests
{
    [Fact]
    public void New_generates_a_non_empty_value()
    {
        CorrelationId.New().Value.Should().NotBeNullOrWhiteSpace();
    }

    [Fact]
    public void New_generates_unique_values()
    {
        CorrelationId.New().Should().NotBe(CorrelationId.New());
    }

    [Fact]
    public void ToString_returns_the_value()
    {
        var id = new CorrelationId("abc123");
        id.ToString().Should().Be("abc123");
    }
}
