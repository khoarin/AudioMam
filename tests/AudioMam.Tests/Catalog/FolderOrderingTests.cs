using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Feature 016 T001 — folder listings (roots and folder contents) order Vietnamese names with
/// the V5 <c>catalog.vietnamese</c> ICU collation, id tiebreaker, matching the file ordering
/// from feature 015 (one alphabet on every surface). The đ/d pair discriminates: vi sorts đ as
/// a distinct letter AFTER all d-names (dương cầm &lt; đàn tranh), while en_US treats đ as a
/// d-variant (đàn tranh &lt; dương cầm) and C sorts bytes. Written first (Principle VIII).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class FolderOrderingTests : IAsyncLifetime
{
    private readonly CatalogApiFactory _factory;

    public FolderOrderingTests(CatalogApiFactory factory) => _factory = factory;

    Task IAsyncLifetime.InitializeAsync() => _factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private sealed record FolderResponse(Guid Id, string Name);
    private sealed record ContentsResponse(List<FolderResponse> Folders);

    private static readonly string[] CreationOrder = ["đàn tranh", "Ca nhạc", "dương cầm", "bản tin"];
    private static readonly string[] VietnameseOrder = ["bản tin", "Ca nhạc", "dương cầm", "đàn tranh"];

    private static async Task<FolderResponse> CreateFolderAsync(HttpClient client, string name, Guid? parentId = null)
    {
        var res = await client.PostAsJsonAsync("/api/folders", new { name, parentId });
        res.StatusCode.Should().Be(HttpStatusCode.Created);
        return (await res.Content.ReadFromJsonAsync<FolderResponse>())!;
    }

    [Fact]
    public async Task Root_folders_list_in_vietnamese_alphabetical_order()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        foreach (var name in CreationOrder) await CreateFolderAsync(client, name);

        var roots = await client.GetFromJsonAsync<List<FolderResponse>>("/api/folders");

        roots!.Select(f => f.Name).Should().Equal(VietnameseOrder);
    }

    [Fact]
    public async Task Child_folders_list_in_vietnamese_alphabetical_order()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var parent = await CreateFolderAsync(client, "Kho lưu trữ");
        foreach (var name in CreationOrder) await CreateFolderAsync(client, name, parent.Id);

        var contents = await client.GetFromJsonAsync<ContentsResponse>($"/api/folders/{parent.Id}/contents");

        contents!.Folders.Select(f => f.Name).Should().Equal(VietnameseOrder);
    }
}
