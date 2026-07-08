using System.Text;
using System.Xml.Linq;
using AudioMam.Domain.Catalog;

namespace AudioMam.Application.Catalog.Mapping;

/// <summary>
/// Pure mapping from a file entry (+ resolved reference display values) to the Dalet-style XML
/// sidecar written beside the exported media (feature 019 US2, data-model §6). Well-formed UTF-8;
/// <see cref="XDocument"/> escapes every value so Vietnamese and markup characters round-trip.
/// The schema is a documented broadcast-standard interpretation, to be validated against the
/// requirements document / downstream ingest spec at review.
/// </summary>
public static class DaletSidecarWriter
{
    public static string Write(
        FileEntry entry, string groupName, string categoryName, string statusCode, string? languageName)
    {
        var root = new XElement("DaletFile",
            new XElement("Name", entry.Name.Value),
            Optional("Title", entry.Title?.Value),
            Optional("Description", entry.Description?.Value),
            Optional("Author", entry.Author?.Value),
            Optional("Editor", entry.Editor?.Value),
            Optional("Source", entry.Source?.Value),
            new XElement("Category", categoryName),
            new XElement("Group", groupName),
            new XElement("Status", statusCode),
            Optional("Language", languageName),
            entry.AirAt is { } air
                ? new XElement("AirDate", air.Value.UtcDateTime.ToString("yyyy-MM-ddTHH:mm:ssZ"))
                : null,
            new XElement("Keywords", entry.Keywords.Select(k => new XElement("Keyword", k.Value))));

        if (entry.Media is { } media)
        {
            root.Add(new XElement("Technical",
                new XElement("Format", media.Format.Wire),
                new XElement("DurationMs", media.DurationMs),
                new XElement("SampleRateHz", media.SampleRateHz),
                new XElement("Channels", media.Channels),
                media.BitDepth is { } bitDepth ? new XElement("BitDepth", bitDepth) : null,
                media.BitRateKbps is { } bitRate ? new XElement("BitRateKbps", bitRate) : null));
        }

        var doc = new XDocument(new XDeclaration("1.0", "utf-8", null), root);
        using var writer = new Utf8StringWriter();
        doc.Save(writer);
        return writer.ToString();
    }

    private static XElement? Optional(string name, string? value)
        => string.IsNullOrEmpty(value) ? null : new XElement(name, value);

    /// <summary>A <see cref="StringWriter"/> that reports UTF-8 so the XML declaration reads
    /// <c>encoding="utf-8"</c> (the default StringWriter reports UTF-16).</summary>
    private sealed class Utf8StringWriter : StringWriter
    {
        public override Encoding Encoding => Encoding.UTF8;
    }
}
