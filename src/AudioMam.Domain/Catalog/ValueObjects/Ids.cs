namespace AudioMam.Domain.Catalog.ValueObjects;

// Typed identifiers for the Catalog context — value equality, no primitive obsession (§IV).

public readonly record struct FolderId(Guid Value)
{
    public static FolderId New() => new(Guid.NewGuid());
}

public readonly record struct FileId(Guid Value)
{
    public static FileId New() => new(Guid.NewGuid());
}

public readonly record struct CategoryId(Guid Value)
{
    public static CategoryId New() => new(Guid.NewGuid());
}

public readonly record struct StatusId(Guid Value)
{
    public static StatusId New() => new(Guid.NewGuid());
}

public readonly record struct LinkId(Guid Value)
{
    public static LinkId New() => new(Guid.NewGuid());
}

public readonly record struct LanguageId(Guid Value)
{
    public static LanguageId New() => new(Guid.NewGuid());
}
