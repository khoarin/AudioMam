namespace AudioMam.Domain.Catalog;

/// <summary>
/// What a catalog file IS (Sprint 22, feature 032, US4): a normal <see cref="Audio"/> asset
/// (media-bearing or a reserved empty entry — every pre-032 file), or a virtual <see cref="Edl"/>
/// file whose content is the client-owned EDL envelope (no media; reopens into the editor).
/// </summary>
public enum FileKind
{
    Audio,
    Edl,
}

/// <summary>Stable wire/storage names for <see cref="FileKind"/> (catalog.files.kind + DTOs).</summary>
public static class FileKinds
{
    public static string ToWire(FileKind kind) => kind switch
    {
        FileKind.Audio => "audio",
        FileKind.Edl => "edl",
        _ => throw new ArgumentOutOfRangeException(nameof(kind), kind, null),
    };

    public static FileKind FromWire(string wire) => wire switch
    {
        "audio" => FileKind.Audio,
        "edl" => FileKind.Edl,
        _ => throw new DomainException($"Unknown file kind '{wire}'."),
    };
}
