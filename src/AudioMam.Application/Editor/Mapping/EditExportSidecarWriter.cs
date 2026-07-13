using System.Text;
using System.Xml.Linq;

namespace AudioMam.Application.Editor.Mapping;

/// <summary>
/// Minimal Dalet-style XML sidecar for an editor watch-folder export (feature 029 US2). An edit is a
/// mixdown with no catalog metadata (unlike a <c>FileEntry</c>), so the sidecar carries only the edit
/// name and the delivered rendition format. Well-formed UTF-8; <see cref="XDocument"/> escapes values
/// so Vietnamese and markup round-trip. A documented interpretation, validated downstream at review.
/// </summary>
public static class EditExportSidecarWriter
{
    public static string Write(string editName, string format)
    {
        var root = new XElement("DaletFile",
            new XElement("Name", editName),
            new XElement("Technical", new XElement("Format", format)));

        var doc = new XDocument(new XDeclaration("1.0", "utf-8", null), root);
        using var writer = new Utf8StringWriter();
        doc.Save(writer);
        return writer.ToString();
    }

    /// <summary>A <see cref="StringWriter"/> that reports UTF-8 so the declaration reads utf-8.</summary>
    private sealed class Utf8StringWriter : StringWriter
    {
        public override Encoding Encoding => Encoding.UTF8;
    }
}
