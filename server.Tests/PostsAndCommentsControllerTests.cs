using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using server.Controllers;
using server.Dto.Comment;
using server.Dto.Posts;
using server.Models;
using server.Services;

namespace server.Tests;

public class PostsAndCommentsControllerTests
{
    [Fact]
    public async Task CreatePost_ValidatesContentAndCommunityMembership()
    {
        var (db, conn) = TestDbFactory.Create();
        await using var _ = db;
        await using var __ = conn;
        using var env = new TempWebHostEnvironment();

        var author = TestDbFactory.SeedUser(db, "a@test.local", "Alice", "Owl");
        var outsider = TestDbFactory.SeedUser(db, "o@test.local", "Oscar", "Owl");
        var category = new Category { Name = "General" };
        db.Categories.Add(category);
        var community = new Community { Name = "Secret", CreatorId = author.Id, Category = category, Image = "/avatar.png" };
        community.Members.Add(author);
        db.Communities.Add(community);
        await db.SaveChangesAsync();

        var controller = new PostsController(db, new ImageService(env), new FakeHubContext<NotificationHub>());
        ControllerTestHelper.SetUser(controller, author.Id);

        var emptyRes = await controller.CreatePost(new CreatePostDto { Title = "No body" });
        Assert.IsType<BadRequestObjectResult>(emptyRes);

        var okRes = await controller.CreatePost(new CreatePostDto
        {
            Title = "  Hello Twilight  ",
            Text = "  First post  ",
            CommunityId = community.Id,
        });
        Assert.IsType<CreatedAtActionResult>(okRes);

        ControllerTestHelper.SetUser(controller, outsider.Id);
        var forbidRes = await controller.CreatePost(new CreatePostDto
        {
            Text = "Sneaky post",
            CommunityId = community.Id,
        });
        Assert.IsType<ForbidResult>(forbidRes);
    }

    [Fact]
    public async Task GetPosts_LikeSaveUpdateDelete_RespectsOwnershipAndSoftDelete()
    {
        var (db, conn) = TestDbFactory.Create();
        await using var _ = db;
        await using var __ = conn;
        using var env = new TempWebHostEnvironment();

        var author = TestDbFactory.SeedUser(db, "author@test.local", "Ada", "Lovelace");
        var reader = TestDbFactory.SeedUser(db, "reader@test.local", "Bob", "Reader");
        var admin = TestDbFactory.SeedUser(db, "admin@test.local", "Elder", "Owl", isElderOwl: true);
        var hub = new FakeHubContext<NotificationHub>();

        var post = new Post
        {
            Title = "Original",
            Text = "Content",
            Type = PostType.Text,
            AuthorId = author.Id,
            CreatedAt = DateTime.UtcNow,
        };
        db.Posts.Add(post);
        await db.SaveChangesAsync();

        var controller = new PostsController(db, new ImageService(env), hub);

        // Reader likes & saves post
        ControllerTestHelper.SetUser(controller, reader.Id);
        var likeRes = await controller.ToggleLike(post.Id);
        Assert.IsType<OkObjectResult>(likeRes);
        Assert.Single(hub.SentMessages);
        Assert.Equal("NewNotification", hub.SentMessages[0].Method);

        var saveRes = await controller.ToggleSave(post.Id);
        Assert.IsType<OkObjectResult>(saveRes);

        var savedList = await controller.GetPosts(new PostQueryParameters { Saved = true, Size = 100 });
        var savedOk = Assert.IsType<OkObjectResult>(savedList);
        var savedPosts = Assert.IsType<List<PostDto>>(savedOk.Value);
        Assert.Single(savedPosts);
        Assert.True(savedPosts[0].IsLiked);
        Assert.True(savedPosts[0].IsSaved);

        // Reader cannot edit or delete author's post
        Assert.IsType<ForbidResult>(await controller.UpdatePost(post.Id, new UpdatePostDto { Text = "Hacked" }));
        Assert.IsType<ForbidResult>(await controller.DeletePost(post.Id));

        // Author updates post
        ControllerTestHelper.SetUser(controller, author.Id);
        var updateRes = await controller.UpdatePost(post.Id, new UpdatePostDto { Title = "Edited", Text = "Updated text" });
        var updateOk = Assert.IsType<OkObjectResult>(updateRes);
        var updatedDto = Assert.IsType<PostDto>(updateOk.Value);
        Assert.Equal("Edited", updatedDto.Title);

        // Empty update rejected
        Assert.IsType<BadRequestObjectResult>(await controller.UpdatePost(post.Id, new UpdatePostDto { Text = "   " }));

        // ElderOwl soft-deletes post
        ControllerTestHelper.SetUser(controller, admin.Id, isElderOwl: true);
        Assert.IsType<NoContentResult>(await controller.DeletePost(post.Id));
        Assert.Empty(await db.Posts.ToListAsync());
        Assert.True((await db.Posts.IgnoreQueryFilters().SingleAsync(p => p.Id == post.Id)).IsDeleted);
    }

    [Fact]
    public async Task CommentsController_CrudAndNotifications()
    {
        var (db, conn) = TestDbFactory.Create();
        await using var _ = db;
        await using var __ = conn;

        var author = TestDbFactory.SeedUser(db, "postauthor@test.local", "Post", "Author");
        var commenter = TestDbFactory.SeedUser(db, "commenter@test.local", "Jane", "Doe");
        var other = TestDbFactory.SeedUser(db, "other@test.local", "Other", "User");
        var hub = new FakeHubContext<NotificationHub>();

        var post = new Post { Text = "Hello", Type = PostType.Text, AuthorId = author.Id };
        db.Posts.Add(post);
        await db.SaveChangesAsync();

        var controller = new CommentsController(db, hub);

        ControllerTestHelper.SetUser(controller, commenter.Id);
        var blank = await controller.CreateComment(new CreateCommentDto { PostId = post.Id, Content = "   " });
        Assert.IsType<BadRequestObjectResult>(blank);

        var createdRes = await controller.CreateComment(new CreateCommentDto { PostId = post.Id, Content = "  Great post!  " });
        Assert.IsType<CreatedAtActionResult>(createdRes);
        Assert.Single(hub.SentMessages);
        Assert.Single(db.Notifications);

        var comment = db.Comments.Single();
        Assert.Equal("Great post!", comment.Content);

        // Non-author cannot edit or delete
        ControllerTestHelper.SetUser(controller, other.Id);
        Assert.IsType<ForbidResult>(await controller.UpdateComment(comment.Id, new UpdateCommentDto { Content = "No" }));
        Assert.IsType<ForbidResult>(await controller.DeleteComment(comment.Id));

        // Author updates & deletes
        ControllerTestHelper.SetUser(controller, commenter.Id);
        Assert.IsType<OkObjectResult>(await controller.UpdateComment(comment.Id, new UpdateCommentDto { Content = "Edited!" }));
        Assert.Equal("Edited!", (await db.Comments.SingleAsync()).Content);

        Assert.IsType<OkObjectResult>(await controller.DeleteComment(comment.Id));
        Assert.Empty(await db.Comments.ToListAsync());
        Assert.True((await db.Comments.IgnoreQueryFilters().SingleAsync()).IsDeleted);
    }
}
