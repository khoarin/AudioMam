using AudioMam.Application.Abstractions;
using AudioMam.Application.Catalog;
using AudioMam.Application.Catalog.Categories;
using AudioMam.Application.Identity;
using AudioMam.Application.Identity.Groups;
using AudioMam.Domain.Catalog;
using AudioMam.Domain.Catalog.Ports;
using AudioMam.Domain.Catalog.ValueObjects;
using AudioMam.Domain.Identity;
using AudioMam.Domain.Identity.Ports;
using FluentAssertions;
using NSubstitute;
using Xunit;

namespace AudioMam.Tests.Application.Catalog;

/// <summary>US2 use-case orchestration with substituted ports: category management (create /
/// rename / delete with in-use protection), groups + membership, and the fixed status list.</summary>
public class ReferenceDataHandlersTests
{
    private readonly ICategoryRepository _categories = Substitute.For<ICategoryRepository>();
    private readonly IGroupRepository _groups = Substitute.For<IGroupRepository>();
    private readonly IReferenceDataReader _references = Substitute.For<IReferenceDataReader>();
    private readonly IUnitOfWork _uow = Substitute.For<IUnitOfWork>();

    // --- Categories ---

    [Fact]
    public async Task CreateCategory_root_persists_and_returns_the_node()
    {
        var dto = await new CreateCategoryHandler(_categories, _uow)
            .ExecuteAsync(new CreateCategoryCommand("Tin tức", null), CancellationToken.None);

        dto.Name.Should().Be("Tin tức");
        await _categories.Received(1).AddAsync(Arg.Any<Category>(), Arg.Any<CancellationToken>());
        await _uow.Received(1).SaveChangesAsync(Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task CreateCategory_under_missing_parent_is_not_found()
    {
        var cmd = new CreateCategoryCommand("Thời sự", Guid.NewGuid());

        await FluentActions.Awaiting(() => new CreateCategoryHandler(_categories, _uow)
                .ExecuteAsync(cmd, CancellationToken.None))
            .Should().ThrowAsync<CategoryNotFoundException>();
    }

    [Fact]
    public async Task CreateCategory_duplicate_sibling_conflicts()
    {
        _categories.ExistsWithNameAsync(null, Arg.Any<string>(), Arg.Any<CancellationToken>()).Returns(true);

        await FluentActions.Awaiting(() => new CreateCategoryHandler(_categories, _uow)
                .ExecuteAsync(new CreateCategoryCommand("Tin tức", null), CancellationToken.None))
            .Should().ThrowAsync<DuplicateCategoryNameException>();
    }

    [Fact]
    public async Task RenameCategory_of_a_system_node_is_rejected()
    {
        var system = Category.Reconstitute(
            CategoryId.New(), CategoryName.Create("Uncategorized"), null, 1, isSystem: true);
        _categories.GetAsync(system.Id, Arg.Any<CancellationToken>()).Returns(system);

        await FluentActions.Awaiting(() => new RenameCategoryHandler(_categories, _uow)
                .ExecuteAsync(new RenameCategoryCommand(system.Id.Value, "Other"), CancellationToken.None))
            .Should().ThrowAsync<SystemCategoryException>();
    }

    [Fact]
    public async Task DeleteCategory_with_children_is_refused()
    {
        var node = Category.CreateRoot(CategoryName.Create("Tin tức"));
        _categories.GetAsync(node.Id, Arg.Any<CancellationToken>()).Returns(node);
        _categories.HasChildrenAsync(node.Id, Arg.Any<CancellationToken>()).Returns(true);

        await FluentActions.Awaiting(() => new DeleteCategoryHandler(_categories, _uow)
                .ExecuteAsync(new DeleteCategoryCommand(node.Id.Value), CancellationToken.None))
            .Should().ThrowAsync<CategoryInUseException>();
        await _categories.DidNotReceive().DeleteAsync(Arg.Any<CategoryId>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task DeleteCategory_referenced_by_live_files_is_refused()
    {
        var node = Category.CreateRoot(CategoryName.Create("Tin tức"));
        _categories.GetAsync(node.Id, Arg.Any<CancellationToken>()).Returns(node);
        _categories.IsReferencedByLiveFilesAsync(node.Id, Arg.Any<CancellationToken>()).Returns(true);

        await FluentActions.Awaiting(() => new DeleteCategoryHandler(_categories, _uow)
                .ExecuteAsync(new DeleteCategoryCommand(node.Id.Value), CancellationToken.None))
            .Should().ThrowAsync<CategoryInUseException>();
    }

    [Fact]
    public async Task DeleteCategory_of_the_system_node_is_refused()
    {
        var system = Category.Reconstitute(
            CategoryId.New(), CategoryName.Create("Uncategorized"), null, 1, isSystem: true);
        _categories.GetAsync(system.Id, Arg.Any<CancellationToken>()).Returns(system);

        await FluentActions.Awaiting(() => new DeleteCategoryHandler(_categories, _uow)
                .ExecuteAsync(new DeleteCategoryCommand(system.Id.Value), CancellationToken.None))
            .Should().ThrowAsync<SystemCategoryException>();
    }

    [Fact]
    public async Task ListCategories_builds_the_tree()
    {
        var root = Category.CreateRoot(CategoryName.Create("Tin tức"));
        var child = Category.CreateChild(root, CategoryName.Create("Thời sự"));
        _categories.GetAllAsync(Arg.Any<CancellationToken>()).Returns([root, child]);

        var tree = await new ListCategoriesHandler(_categories).ExecuteAsync(CancellationToken.None);

        var rootNode = tree.Should().ContainSingle().Subject;
        rootNode.Name.Should().Be("Tin tức");
        rootNode.Children.Should().ContainSingle().Which.Name.Should().Be("Thời sự");
    }

    // --- Statuses ---

    [Fact]
    public async Task ListStatuses_returns_the_fixed_set()
    {
        var statuses = new[]
        {
            new Status(StatusId.New(), "New", IsInitial: true),
            new Status(StatusId.New(), "Ready", IsInitial: false),
        };
        _references.ListStatusesAsync(Arg.Any<CancellationToken>()).Returns(statuses);

        var dtos = await new ListStatusesHandler(_references).ExecuteAsync(CancellationToken.None);

        dtos.Should().HaveCount(2);
        dtos.Single(s => s.IsInitial).Code.Should().Be("New");
    }

    // --- Groups ---

    [Fact]
    public async Task CreateGroup_persists_and_returns_it()
    {
        var dto = await new CreateGroupHandler(_groups, _uow)
            .ExecuteAsync(new CreateGroupCommand("Ban biên tập"), CancellationToken.None);

        dto.Name.Should().Be("Ban biên tập");
        await _groups.Received(1).AddAsync(Arg.Any<Group>(), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task CreateGroup_duplicate_name_conflicts()
    {
        _groups.ExistsWithNameAsync(Arg.Any<string>(), Arg.Any<CancellationToken>()).Returns(true);

        await FluentActions.Awaiting(() => new CreateGroupHandler(_groups, _uow)
                .ExecuteAsync(new CreateGroupCommand("Editors"), CancellationToken.None))
            .Should().ThrowAsync<DuplicateGroupNameException>();
    }

    [Fact]
    public async Task AddGroupMember_adds_and_persists()
    {
        var group = Group.Create(GroupName.Create("Editors"));
        var user = UserId.New();
        _groups.GetAsync(group.Id, Arg.Any<CancellationToken>()).Returns(group);
        _groups.UserExistsAsync(user, Arg.Any<CancellationToken>()).Returns(true);

        await new AddGroupMemberHandler(_groups, _uow)
            .ExecuteAsync(new AddGroupMemberCommand(group.Id.Value, user.Value), CancellationToken.None);

        group.Members.Should().Contain(user);
        await _groups.Received(1).UpdateAsync(group, Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task AddGroupMember_with_unknown_user_is_not_found()
    {
        var group = Group.Create(GroupName.Create("Editors"));
        _groups.GetAsync(group.Id, Arg.Any<CancellationToken>()).Returns(group);
        _groups.UserExistsAsync(Arg.Any<UserId>(), Arg.Any<CancellationToken>()).Returns(false);

        await FluentActions.Awaiting(() => new AddGroupMemberHandler(_groups, _uow)
                .ExecuteAsync(new AddGroupMemberCommand(group.Id.Value, Guid.NewGuid()), CancellationToken.None))
            .Should().ThrowAsync<UserNotFoundException>();
    }

    [Fact]
    public async Task RemoveGroupMember_removes_and_persists()
    {
        var group = Group.Create(GroupName.Create("Editors"));
        var user = UserId.New();
        group.AddMember(user);
        _groups.GetAsync(group.Id, Arg.Any<CancellationToken>()).Returns(group);

        await new RemoveGroupMemberHandler(_groups, _uow)
            .ExecuteAsync(new RemoveGroupMemberCommand(group.Id.Value, user.Value), CancellationToken.None);

        group.Members.Should().BeEmpty();
        await _groups.Received(1).UpdateAsync(group, Arg.Any<CancellationToken>());
    }
}
