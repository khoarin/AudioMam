using System.Text;
using AudioMam.Domain;
using AudioMam.Domain.Editor.ValueObjects;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Domain.Editor;

/// <summary>Sprint 15 T029 (feature 023) — the EDL document envelope: required, well-formed JSON, size
/// capped. The domain treats it opaquely (segment rules live in the front-end engine).</summary>
public class EditDocumentTests
{
    private const string ValidEnvelope =
        "{\"version\":1,\"timeline\":{\"sampleRate\":48000},\"tracks\":[]}";

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void Rejects_empty(string? raw)
        => FluentActions.Invoking(() => EditDocument.Create(raw)).Should().Throw<DomainException>();

    [Fact]
    public void Rejects_malformed_json()
        => FluentActions.Invoking(() => EditDocument.Create("{ not json"))
            .Should().Throw<DomainException>();

    [Fact]
    public void Accepts_a_well_formed_envelope_verbatim()
        => EditDocument.Create(ValidEnvelope).Json.Should().Be(ValidEnvelope);

    [Fact]
    public void Rejects_a_payload_over_the_size_cap()
    {
        var huge = "{\"blob\":\"" + new string('x', EditDocument.MaxBytes) + "\"}";
        Encoding.UTF8.GetByteCount(huge).Should().BeGreaterThan(EditDocument.MaxBytes);
        FluentActions.Invoking(() => EditDocument.Create(huge)).Should().Throw<DomainException>();
    }
}
