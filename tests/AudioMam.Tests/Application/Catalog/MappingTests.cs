using AudioMam.Application.Catalog.Mapping;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using FluentAssertions;
using Xunit;

namespace AudioMam.Tests.Application.Catalog;

public class MappingTests
{
    [Fact]
    public void Folder_projects_to_flat_dto()
    {
        var owner = UserId.New();
        var folder = Folder.CreateRoot(FolderName.Create("Newsroom"), owner, isPersonal: true);

        var dto = folder.ToDto();

        dto.Id.Should().Be(folder.Id.Value);
        dto.Name.Should().Be("Newsroom");
        dto.OwnerId.Should().Be(owner.Value);
        dto.IsPersonal.Should().BeTrue();
        dto.ParentId.Should().BeNull();
    }
}
