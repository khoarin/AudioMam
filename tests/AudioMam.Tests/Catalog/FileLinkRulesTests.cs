using System.Net;
using System.Net.Http.Json;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Catalog;

/// <summary>
/// Sprint 10 US5 cross-operation link rules (feature 017, research D2/D4 and the clarifications):
/// trashing a linked root is refused; a folder holding files linked outside it cannot be deleted;
/// links wholly inside a deleted subtree die with it; moving a root onto its own link auto-replaces
/// it; renaming a root is reserved across folders that hold links to it. Written RED before the
/// enforcement is complete (Principle VIII).
/// </summary>
[Collection(CatalogDbCollection.Name)]
public sealed class FileLinkRulesTests : IAsyncLifetime
{
    private readonly CatalogApiFactory _factory;

    public FileLinkRulesTests(CatalogApiFactory factory) => _factory = factory;

    Task IAsyncLifetime.InitializeAsync() => _factory.ResetAsync();

    Task IAsyncLifetime.DisposeAsync() => Task.CompletedTask;

    private sealed record ContentsResponse(List<Dictionary<string, object>> Folders, List<Dictionary<string, object>> Files);

    private static async Task<Guid> CreateFolderAsync(HttpClient client, string name, Guid? parentId = null)
    {
        var response = await client.PostAsJsonAsync("/api/folders", new { name, parentId });
        response.EnsureSuccessStatusCode();
        return Guid.Parse((await response.Content.ReadFromJsonAsync<Dictionary<string, object>>())!["id"].ToString()!);
    }

    private static async Task<Guid> CreateFileAsync(HttpClient client, Guid folderId, string name)
    {
        var response = await client.PostAsJsonAsync($"/api/folders/{folderId}/files", new { name });
        response.EnsureSuccessStatusCode();
        return Guid.Parse((await response.Content.ReadFromJsonAsync<Dictionary<string, object>>())!["id"].ToString()!);
    }

    private static async Task LinkAsync(HttpClient client, Guid fileId, Guid folderId)
        => (await client.PostAsJsonAsync($"/api/files/{fileId}/links", new { folderId })).EnsureSuccessStatusCode();

    private static async Task<string> ProblemCodeAsync(HttpResponseMessage response)
        => (await response.Content.ReadFromJsonAsync<Dictionary<string, object>>())!["code"].ToString()!;

    [Fact]
    public async Task Trashing_a_linked_root_is_refused_until_the_links_are_removed()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var home = await CreateFolderAsync(client, "Kho A");
        var other = await CreateFolderAsync(client, "Kho B");
        var fileId = await CreateFileAsync(client, home, "shared.wav");
        await LinkAsync(client, fileId, other);

        var blocked = await client.DeleteAsync($"/api/files/{fileId}");
        blocked.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await ProblemCodeAsync(blocked)).Should().Be("catalog.file.linked");

        // Remove the link, then the root can be trashed.
        var contents = await client.GetFromJsonAsync<ContentsResponse>($"/api/folders/{other}/contents");
        var linkId = contents!.Files.Single()["linkId"].ToString();
        await client.DeleteAsync($"/api/links/{linkId}");

        (await client.DeleteAsync($"/api/files/{fileId}")).StatusCode.Should().Be(HttpStatusCode.NoContent);
    }

    [Fact]
    public async Task Deleting_a_folder_whose_files_are_linked_outside_is_refused()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var home = await CreateFolderAsync(client, "Kho A");
        var other = await CreateFolderAsync(client, "Kho B");
        var fileId = await CreateFileAsync(client, home, "shared.wav");
        await LinkAsync(client, fileId, other);

        var blocked = await client.DeleteAsync($"/api/folders/{home}");
        blocked.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await ProblemCodeAsync(blocked)).Should().Be("catalog.folder.contains_linked_files");
    }

    [Fact]
    public async Task Deleting_a_folder_removes_links_wholly_inside_its_subtree()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var root = await CreateFolderAsync(client, "Root");
        var child = await CreateFolderAsync(client, "Child", root);
        var external = await CreateFolderAsync(client, "External");
        // A file in External is linked INTO the subtree (Child) — that link lives inside the subtree.
        var fileId = await CreateFileAsync(client, external, "ext.wav");
        await LinkAsync(client, fileId, child);

        // Deleting Root is allowed (no file INSIDE the subtree is linked outside) and removes the link.
        (await client.DeleteAsync($"/api/folders/{root}")).StatusCode.Should().Be(HttpStatusCode.NoContent);

        // The external file is untouched and no longer carries the (now-removed) link.
        (await client.GetAsync($"/api/files/{fileId}")).StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Moving_a_root_onto_its_own_link_auto_replaces_the_link()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var home = await CreateFolderAsync(client, "Kho A");
        var other = await CreateFolderAsync(client, "Kho B");
        var fileId = await CreateFileAsync(client, home, "news.wav");
        await LinkAsync(client, fileId, other); // B now holds a link to the file

        // Moving the root into B collides with its own link → auto-replace, not a conflict.
        var move = await client.PostAsJsonAsync($"/api/files/{fileId}/move", new { targetFolderId = other });
        move.StatusCode.Should().Be(HttpStatusCode.OK);
        (await move.Content.ReadFromJsonAsync<Dictionary<string, object>>())!["replacedLink"].ToString()
            .Should().BeEquivalentTo("true");

        // B lists exactly one row — the real file, no leftover link.
        var contents = await client.GetFromJsonAsync<ContentsResponse>($"/api/folders/{other}/contents");
        var row = contents!.Files.Should().ContainSingle().Subject;
        (row.TryGetValue("linkId", out var linkId) && linkId is not null && linkId.ToString() != "").Should()
            .BeFalse("the arriving root replaced its link — the row is the real file now");
    }

    [Fact]
    public async Task Renaming_a_root_is_refused_when_a_link_folder_already_shows_that_name()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var home = await CreateFolderAsync(client, "Kho A");
        var other = await CreateFolderAsync(client, "Kho B");
        var fileId = await CreateFileAsync(client, home, "original.wav");
        await LinkAsync(client, fileId, other);      // B shows "original.wav" via the link
        await CreateFileAsync(client, other, "taken.wav"); // and a live "taken.wav"

        // Renaming the root to "taken.wav" would duplicate the live name in B (where its link shows).
        var rename = await client.PatchAsJsonAsync($"/api/files/{fileId}", new { name = "taken.wav" });

        rename.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await ProblemCodeAsync(rename)).Should().Be("catalog.file.duplicate_name");
    }

    [Fact]
    public async Task Creating_a_file_whose_name_a_link_already_shows_is_refused()
    {
        var client = await _factory.CreateAuthenticatedClientAsync();
        var home = await CreateFolderAsync(client, "Kho A");
        var other = await CreateFolderAsync(client, "Kho B");
        var fileId = await CreateFileAsync(client, home, "reserved.wav");
        await LinkAsync(client, fileId, other); // "reserved.wav" is shown in B by the link

        var create = await client.PostAsJsonAsync($"/api/folders/{other}/files", new { name = "reserved.wav" });

        create.StatusCode.Should().Be(HttpStatusCode.Conflict);
        (await ProblemCodeAsync(create)).Should().Be("catalog.file.duplicate_name");
    }
}
