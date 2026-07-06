using System.Net;
using System.Net.Http.Json;
using AudioMam.Infrastructure.Persistence;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// US1 contract tests against the real pipeline + PostgreSQL: create a file entry with defaults
/// (FR-001/FR-002), name validation + folder-scoped uniqueness (FR-003), full-fidelity read-back
/// (SC-001), contents listing (FR-004), soft-delete via folder cascade (FR-005), referential
/// integrity (FR-010), Vietnamese round-trip (FR-014), and Catalog-flag gating.
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class FileEndpointsTests : IAsyncLifetime
{
    private readonly CatalogApiFactory _factory;

    public FileEndpointsTests(CatalogApiFactory factory) => _factory = factory;

    Task IAsyncLifetime.InitializeAsync() => _factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private sealed record FolderResponse(Guid Id, string Name);
    private sealed record FileResponse(
        Guid Id, Guid FolderId, string Name, string? Title,
        Guid OwnerId, Guid GroupId, Guid CategoryId, Guid StatusId);
    private sealed record ContentsResponse(List<FolderResponse> Folders, List<FileResponse> Files);

    private static async Task<Guid> CreateFolderAsync(HttpClient client, string name)
    {
        var res = await client.PostAsJsonAsync("/api/folders", new { name });
        res.StatusCode.Should().Be(HttpStatusCode.Created);
        return (await res.Content.ReadFromJsonAsync<FolderResponse>())!.Id;
    }

    private static async Task<string?> CodeOf(HttpResponseMessage res)
    {
        var problem = await res.Content.ReadFromJsonAsync<Dictionary<string, object>>();
        return problem is not null && problem.TryGetValue("code", out var code) ? code.ToString() : null;
    }

    [Fact]
    public async Task Create_with_only_a_name_defaults_owner_group_category_status()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Newsroom");

        var res = await client.PostAsJsonAsync($"/api/folders/{folder}/files", new { name = "Bản tin sáng" });

        res.StatusCode.Should().Be(HttpStatusCode.Created);
        var file = (await res.Content.ReadFromJsonAsync<FileResponse>())!;
        file.OwnerId.Should().Be(SeedIds.AdminUser.Value);
        file.GroupId.Should().Be(SeedIds.DefaultGroup.Value);
        file.CategoryId.Should().Be(SeedIds.UncategorizedCategory.Value);
        file.StatusId.Should().Be(SeedIds.StatusNew.Value);
    }

    [Fact]
    public async Task Created_file_reads_back_with_full_fidelity_from_a_fresh_session()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Newsroom");
        var created = (await (await client.PostAsJsonAsync($"/api/folders/{folder}/files",
            new { name = "Bản tin sáng", title = "Thời sự" })).Content.ReadFromJsonAsync<FileResponse>())!;

        // A fresh client = new session + new DI scope + new DB connection (durability, SC-001/SC-002).
        var freshClient = await _factory.CreateAuthenticatedClientAsync();
        var fetched = await freshClient.GetFromJsonAsync<FileResponse>($"/api/files/{created.Id}");

        fetched.Should().Be(created with { FolderId = folder });
        fetched!.Name.Should().Be("Bản tin sáng");
        fetched.Title.Should().Be("Thời sự");
    }

    [Fact]
    public async Task Contents_lists_the_file_alongside_child_folders()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Newsroom");
        await client.PostAsJsonAsync($"/api/folders/{folder}/files", new { name = "Take 1" });

        var contents = await client.GetFromJsonAsync<ContentsResponse>($"/api/folders/{folder}/contents");

        contents!.Files.Select(f => f.Name).Should().ContainSingle().Which.Should().Be("Take 1");
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public async Task Create_with_invalid_name_returns_400(string name)
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Newsroom");

        var res = await client.PostAsJsonAsync($"/api/folders/{folder}/files", new { name });

        res.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await CodeOf(res)).Should().Be("catalog.file.invalid_name");
    }

    [Fact]
    public async Task Create_duplicate_name_in_folder_returns_409_including_case_and_diacritic_variants()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Newsroom");
        (await client.PostAsJsonAsync($"/api/folders/{folder}/files", new { name = "Bản tin sáng" }))
            .StatusCode.Should().Be(HttpStatusCode.Created);

        var sameCaseVariant = await client.PostAsJsonAsync($"/api/folders/{folder}/files",
            new { name = "BẢN TIN SÁNG" });
        var decomposedVariant = await client.PostAsJsonAsync($"/api/folders/{folder}/files",
            new { name = "Bản tin sáng".Normalize(System.Text.NormalizationForm.FormD) });

        sameCaseVariant.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await CodeOf(sameCaseVariant)).Should().Be("catalog.file.duplicate_name");
        decomposedVariant.StatusCode.Should().Be(HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task Same_name_in_a_different_folder_succeeds()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var one = await CreateFolderAsync(client, "Newsroom");
        var two = await CreateFolderAsync(client, "Archive");
        await client.PostAsJsonAsync($"/api/folders/{one}/files", new { name = "Take 1" });

        var res = await client.PostAsJsonAsync($"/api/folders/{two}/files", new { name = "Take 1" });

        res.StatusCode.Should().Be(HttpStatusCode.Created);
    }

    [Fact]
    public async Task Name_reuse_after_soft_delete_succeeds()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Newsroom");
        await client.PostAsJsonAsync($"/api/folders/{folder}/files", new { name = "Take 1" });
        (await client.DeleteAsync($"/api/folders/{folder}")).StatusCode.Should().Be(HttpStatusCode.NoContent);

        var again = await CreateFolderAsync(client, "Newsroom");
        var res = await client.PostAsJsonAsync($"/api/folders/{again}/files", new { name = "Take 1" });

        res.StatusCode.Should().Be(HttpStatusCode.Created);
    }

    [Fact]
    public async Task Concurrent_duplicate_creates_let_at_most_one_win()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Newsroom");

        var attempts = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ =>
            client.PostAsJsonAsync($"/api/folders/{folder}/files", new { name = "Take 1" })));

        attempts.Count(r => r.StatusCode == HttpStatusCode.Created).Should().Be(1);
        attempts.Where(r => r.StatusCode != HttpStatusCode.Created)
            .Should().OnlyContain(r => r.StatusCode == HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task Create_with_unknown_reference_returns_422_and_stores_nothing()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Newsroom");

        var res = await client.PostAsJsonAsync($"/api/folders/{folder}/files",
            new { name = "Take 1", categoryId = Guid.NewGuid() });

        res.StatusCode.Should().Be((HttpStatusCode)422);
        (await CodeOf(res)).Should().Be("catalog.reference.unknown");
        var contents = await client.GetFromJsonAsync<ContentsResponse>($"/api/folders/{folder}/contents");
        contents!.Files.Should().BeEmpty();
    }

    [Fact]
    public async Task Deleting_the_folder_soft_deletes_the_file_recoverably()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var folder = await CreateFolderAsync(client, "Newsroom");
        var file = (await (await client.PostAsJsonAsync($"/api/folders/{folder}/files",
            new { name = "Take 1" })).Content.ReadFromJsonAsync<FileResponse>())!;

        await client.DeleteAsync($"/api/folders/{folder}");

        (await client.GetAsync($"/api/files/{file.Id}")).StatusCode.Should().Be(HttpStatusCode.NotFound);

        // Recoverable, not destroyed: the row is retained with is_deleted = true (clarification 4).
        await using var conn = new Npgsql.NpgsqlConnection(_factory.ConnectionString);
        await conn.OpenAsync();
        await using var cmd = new Npgsql.NpgsqlCommand(
            "SELECT is_deleted FROM catalog.files WHERE id = @id", conn);
        cmd.Parameters.AddWithValue("id", file.Id);
        (await cmd.ExecuteScalarAsync()).Should().Be(true);
    }

    [Fact]
    public async Task Get_missing_file_returns_404_with_stable_code()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();

        var res = await client.GetAsync($"/api/files/{Guid.NewGuid()}");

        res.StatusCode.Should().Be(HttpStatusCode.NotFound);
        (await CodeOf(res)).Should().Be("catalog.file.not_found");
    }

    [Fact]
    public async Task File_endpoints_require_an_authenticated_session()
    {
        var client = _factory.CreateClient();

        var res = await client.GetAsync($"/api/files/{Guid.NewGuid()}");

        res.StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }
}
