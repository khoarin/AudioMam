using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using Dapper;

namespace AudioMam.Infrastructure.Persistence;

/// <summary>Dapper adapter for <see cref="ILanguageReader"/> — the fixed V7 language seed
/// (feature 018): list for the AM form's pick-list, existence for FR-004 validation.</summary>
public sealed class LanguageReader(CatalogSession session) : ILanguageReader
{
    private sealed class LanguageRow
    {
        public Guid Id { get; set; }
        public string Code { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
    }

    public async Task<IReadOnlyList<Language>> ListAsync(CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        var rows = await conn.QueryAsync<LanguageRow>(new CommandDefinition(
            "SELECT id AS Id, code AS Code, name AS Name FROM catalog.languages ORDER BY code",
            transaction: session.Transaction, cancellationToken: ct));
        return rows.Select(r => new Language(new LanguageId(r.Id), r.Code, r.Name)).ToList();
    }

    public async Task<bool> ExistsAsync(LanguageId id, CancellationToken ct)
    {
        var conn = await session.GetConnectionAsync(ct);
        return await conn.ExecuteScalarAsync<bool>(new CommandDefinition(
            "SELECT EXISTS (SELECT 1 FROM catalog.languages WHERE id = @id)",
            new { id = id.Value }, session.Transaction, cancellationToken: ct));
    }
}
