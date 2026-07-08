using System.Text;

namespace AudioMam.Application.Catalog.Search;

/// <summary>
/// The advanced boolean query, parsed into <b>disjunctive normal form</b> (feature 022, FR-001–FR-004,
/// research §1). Pure and infrastructure-free so precedence and repair are unit-testable without a
/// database. Grammar is <b>flat</b>: bare terms, quoted "phrases", and the uppercase operators
/// <c>AND</c> / <c>OR</c> / <c>NOT</c>; precedence is fixed <c>NOT</c> &gt; <c>AND</c> &gt; <c>OR</c>
/// with <b>no parentheses</b>. Bare adjacent operands bind with implicit <c>AND</c> (so a Sprint 13
/// query keeps its meaning). Parsing is <b>non-fatal</b> (FR-003): dangling/doubled/leading operators
/// are repaired and a deterministic result is always produced. Diacritic/case folding stays in the
/// reader (via <c>catalog.f_unaccent</c>), so literals are carried verbatim (FR-021).
/// </summary>
public sealed class SearchQuery
{
    /// <summary>Minimum length of the longest required literal before a text search runs (FR-013,
    /// frozen from Sprint 13). Measured on the longest required term/phrase so a short excluded term
    /// (e.g. <c>NOT ok</c>) cannot defeat the gate.</summary>
    public const int MinimumLength = 3;

    private SearchQuery(IReadOnlyList<AndGroup> groups)
    {
        Groups = groups;
        var longestRequired = groups
            .SelectMany(g => g.Required)
            .Select(l => l.Text.Length)
            .DefaultIfEmpty(0)
            .Max();
        MeetsMinimumLength = longestRequired >= MinimumLength;
    }

    /// <summary>OR-ed groups; each is an AND of required literals with optional exclusions. Empty
    /// when the query contributes no positive term (a filters-only or NOT-only query).</summary>
    public IReadOnlyList<AndGroup> Groups { get; }

    /// <summary>True when at least one group carries a required literal to search for.</summary>
    public bool HasQuery => Groups.Count > 0;

    /// <summary>True when the longest required literal reaches the 3-character minimum.</summary>
    public bool MeetsMinimumLength { get; }

    public static SearchQuery Parse(string? raw)
    {
        var normalized = (raw ?? string.Empty).Normalize(NormalizationForm.FormC).Trim();
        var tokens = Tokenize(normalized);

        var groups = new List<AndGroup>();
        var required = new List<Literal>();
        var excluded = new List<Literal>();
        var pendingNot = false;

        void FinishGroup()
        {
            // A group stands only if it has a positive term — a bag of exclusions cannot mean
            // "everything except" (FR-003 repair). Excluded literals without a required sibling drop.
            if (required.Count > 0)
                groups.Add(new AndGroup(required.ToArray(), excluded.ToArray()));
            required = [];
            excluded = [];
        }

        foreach (var token in tokens)
        {
            switch (token.Kind)
            {
                case TokenKind.Or:
                    FinishGroup();            // OR closes the current AND-group and opens the next.
                    pendingNot = false;       // a dangling NOT before OR is dropped (repair).
                    break;
                case TokenKind.And:
                    pendingNot = false;       // AND is a no-op between operands; NOT AND ⇒ NOT dropped.
                    break;
                case TokenKind.Not:
                    pendingNot = true;        // applies to the next operand; doubled NOT stays negated.
                    break;
                default:
                    var literal = new Literal(token.Text, token.Kind == TokenKind.Phrase);
                    (pendingNot ? excluded : required).Add(literal);
                    pendingNot = false;
                    break;
            }
        }

        FinishGroup();
        return new SearchQuery(groups);
    }

    private static List<Token> Tokenize(string s)
    {
        var tokens = new List<Token>();
        var i = 0;
        while (i < s.Length)
        {
            var c = s[i];
            if (char.IsWhiteSpace(c)) { i++; continue; }

            if (c == '"')
            {
                var end = s.IndexOf('"', i + 1);
                if (end < 0) end = s.Length;                 // unterminated quote ⇒ to end (repair).
                var phrase = s[(i + 1)..end].Trim();
                if (phrase.Length > 0) tokens.Add(new Token(TokenKind.Phrase, phrase));
                i = end + 1;
                continue;
            }

            var start = i;
            while (i < s.Length && !char.IsWhiteSpace(s[i]) && s[i] != '"') i++;
            var word = s[start..i];

            tokens.Add(word switch
            {
                "AND" => new Token(TokenKind.And, word),
                "OR" => new Token(TokenKind.Or, word),
                "NOT" => new Token(TokenKind.Not, word),
                // Only terms carrying a letter or digit count; a punctuation-only token is dropped.
                _ when word.Any(char.IsLetterOrDigit) => new Token(TokenKind.Term, word),
                _ => new Token(TokenKind.Skip, word),
            });
        }

        return tokens.Where(t => t.Kind != TokenKind.Skip).ToList();
    }

    private enum TokenKind { Term, Phrase, And, Or, Not, Skip }

    private readonly record struct Token(TokenKind Kind, string Text);
}

/// <summary>A single query operand: a bare term or a quoted phrase (matched as a contiguous span).</summary>
public sealed record Literal(string Text, bool IsPhrase);

/// <summary>One AND-group of the DNF: all <see cref="Required"/> literals must match and none of the
/// <see cref="Excluded"/> literals may match. Literals are diacritic-/case-folded substrings in the
/// reader (FR-003a/FR-007).</summary>
public sealed record AndGroup(IReadOnlyList<Literal> Required, IReadOnlyList<Literal> Excluded);
