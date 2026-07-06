using AudioMam.Domain;
using AudioMam.Domain.Shell.ValueObjects;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Domain.Shell;

public class WorkspaceSnapshotTests
{
    private const string ValidEnvelope =
        """{"version":1,"layout":{},"toolbar":{"shown":[],"iconOverrides":{}}}""";

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void Rejects_empty_or_whitespace(string? raw)
        => FluentActions.Invoking(() => WorkspaceSnapshot.Create(raw)).Should().Throw<DomainException>();

    [Theory]
    [InlineData("not json at all")]
    [InlineData("{\"version\":1,")]
    public void Rejects_malformed_json(string raw)
        => FluentActions.Invoking(() => WorkspaceSnapshot.Create(raw)).Should().Throw<DomainException>();

    [Fact]
    public void Accepts_a_wellformed_envelope_and_preserves_it_verbatim()
        => WorkspaceSnapshot.Create(ValidEnvelope).Json.Should().Be(ValidEnvelope);

    [Fact]
    public void Rejects_payloads_over_the_size_cap()
    {
        // A single long string value pushes the UTF-8 size past 256 KB.
        var oversized =
            "{\"version\":1,\"layout\":{\"pad\":\"" + new string('x', WorkspaceSnapshot.MaxBytes) + "\"},\"toolbar\":{}}";

        FluentActions.Invoking(() => WorkspaceSnapshot.Create(oversized))
            .Should().Throw<DomainException>().WithMessage("*256*");
    }

    [Fact]
    public void Size_cap_counts_utf8_bytes_not_chars()
    {
        // Vietnamese characters are multi-byte in UTF-8; just under the cap in chars but over in bytes.
        var multiByte = new string('ộ', WorkspaceSnapshot.MaxBytes / 2);
        var oversized =
            "{\"version\":1,\"layout\":{\"pad\":\"" + multiByte + "\"},\"toolbar\":{}}";

        FluentActions.Invoking(() => WorkspaceSnapshot.Create(oversized))
            .Should().Throw<DomainException>();
    }
}
