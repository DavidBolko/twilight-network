using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using server.Dto.Posts;
using server.Models;
using server.Services;

namespace server.Tests;

public class UsersControllerTests
{
    [Fact]
    public async Task Me_AndUpdateMe_UpdatesProfileAvatarAndValidatesInput()
    {
        var (db, conn) = TestDbFactory.Create();
        await using var _ = db;
        await using var __ = conn;
        using var env = new TempWebHostEnvironment();

        var hasher = new PasswordHasher<ApplicationUser>();
        var revocations = new SessionRevocationService();
        var imageService = new ImageService(env);
        var user = TestDbFactory.SeedUser(db, "alice@test.local", "Alice", "Owl");

        var controller = new UsersController(db, imageService, hasher, revocations);
        ControllerTestHelper.SetUser(controller, user.Id);

        // Me returns CurrentUserDto without PasswordHash
        var meRes = Assert.IsType<OkObjectResult>(await controller.Me());
        var meDto = Assert.IsType<CurrentUserDto>(meRes.Value);
        Assert.Equal(user.Id, meDto.Id);
        Assert.Equal("alice@test.local", meDto.Email);
        Assert.Null(typeof(CurrentUserDto).GetProperty("PasswordHash"));

        // Reject blank names
        var badRes = await controller.UpdateMe(new UpdateProfileDto
        {
            FirstName = "   ",
            LastName = "Owl",
        });
        Assert.IsType<BadRequestObjectResult>(badRes);

        // Upload initial avatar and update profile
        var firstAvatar = TestFormFileHelper.CreatePngFile("first.png", 4, 4);
        var firstRes = Assert.IsType<OkObjectResult>(await controller.UpdateMe(new UpdateProfileDto
        {
            FirstName = "  Alicia  ",
            LastName = "  Night  ",
            About = "  Hello Twilight  ",
            Avatar = firstAvatar,
        }));
        var firstDto = Assert.IsType<CurrentUserDto>(firstRes.Value);
        Assert.Equal("Alicia", firstDto.FirstName);
        Assert.Equal("Night", firstDto.LastName);
        Assert.Equal("Hello Twilight", firstDto.About);
        Assert.StartsWith("/uploads/avatars/", firstDto.Avatar);

        var firstPath = Path.Combine(env.WebRootPath, firstDto.Avatar!.TrimStart('/').Replace('/', Path.DirectorySeparatorChar));
        Assert.True(File.Exists(firstPath));

        // Upload second avatar; old uploaded avatar is deleted
        var secondAvatar = TestFormFileHelper.CreatePngFile("second.png", 4, 4);
        var secondRes = Assert.IsType<OkObjectResult>(await controller.UpdateMe(new UpdateProfileDto
        {
            FirstName = "Alicia",
            LastName = "Night",
            About = "   ",
            Avatar = secondAvatar,
        }));
        var secondDto = Assert.IsType<CurrentUserDto>(secondRes.Value);
        Assert.Null(secondDto.About);
        Assert.NotEqual(firstDto.Avatar, secondDto.Avatar);
        Assert.False(File.Exists(firstPath));

        var secondPath = Path.Combine(env.WebRootPath, secondDto.Avatar!.TrimStart('/').Replace('/', Path.DirectorySeparatorChar));
        Assert.True(File.Exists(secondPath));
    }

    [Fact]
    public async Task ChangePassword_VerifiesCurrentPasswordAndUpdatesHash()
    {
        var (db, conn) = TestDbFactory.Create();
        await using var _ = db;
        await using var __ = conn;
        using var env = new TempWebHostEnvironment();

        var hasher = new PasswordHasher<ApplicationUser>();
        var user = TestDbFactory.SeedUser(db, "pw@test.local", "Pat", "Owl", password: "OldPassword123!");
        var oldHash = user.PasswordHash;

        var controller = new UsersController(db, new ImageService(env), hasher, new SessionRevocationService());
        ControllerTestHelper.SetUser(controller, user.Id);

        var wrongRes = await controller.ChangePassword(new ChangePasswordDto
        {
            CurrentPassword = "WrongPassword!",
            NewPassword = "NewPassword456!",
        });
        Assert.IsType<BadRequestObjectResult>(wrongRes);
        Assert.Equal(oldHash, (await db.Users.AsNoTracking().SingleAsync(u => u.Id == user.Id)).PasswordHash);

        var okRes = await controller.ChangePassword(new ChangePasswordDto
        {
            CurrentPassword = "OldPassword123!",
            NewPassword = "NewPassword456!",
        });
        Assert.IsType<NoContentResult>(okRes);

        var updated = await db.Users.AsNoTracking().SingleAsync(u => u.Id == user.Id);
        Assert.NotEqual(oldHash, updated.PasswordHash);
        Assert.NotEqual(
            PasswordVerificationResult.Failed,
            hasher.VerifyHashedPassword(updated, updated.PasswordHash, "NewPassword456!"));
    }

    [Fact]
    public async Task DeleteAccount_VerifiesPasswordSoftDeletesContentAnonymizesUserAndRevokesSession()
    {
        var (db, conn) = TestDbFactory.Create();
        await using var _ = db;
        await using var __ = conn;
        using var env = new TempWebHostEnvironment();

        var hasher = new PasswordHasher<ApplicationUser>();
        var revocations = new SessionRevocationService();
        var user = TestDbFactory.SeedUser(db, "bye@test.local", "Bye", "Owl", isElderOwl: true, password: "DeleteMe123!");

        var post = new Post { Title = "Mine", Text = "Body", Type = PostType.Text, AuthorId = user.Id };
        db.Posts.Add(post);
        await db.SaveChangesAsync();

        var comment = new Comment { PostId = post.Id, AuthorId = user.Id, Content = "My comment" };
        db.Comments.Add(comment);
        await db.SaveChangesAsync();

        var controller = new UsersController(db, new ImageService(env), hasher, revocations);
        var fakeAuth = ControllerTestHelper.SetUser(controller, user.Id, isElderOwl: true, jti: "jti-del-1");

        var wrongRes = await controller.DeleteAccount(new DeleteAccountDto { Password = "nope" });
        Assert.IsType<BadRequestObjectResult>(wrongRes);
        Assert.False(revocations.IsRevoked("jti-del-1"));
        Assert.Empty(fakeAuth.SignOutCalls);

        var okRes = await controller.DeleteAccount(new DeleteAccountDto { Password = "DeleteMe123!" });
        Assert.IsType<NoContentResult>(okRes);

        db.ChangeTracker.Clear();
        var anonymized = await db.Users.AsNoTracking().SingleAsync(u => u.Id == user.Id);
        Assert.Equal("Deleted", anonymized.FirstName);
        Assert.Equal("User", anonymized.LastName);
        Assert.Null(anonymized.Email);
        Assert.Null(anonymized.About);
        Assert.Equal("/anonymous.png", anonymized.Avatar);
        Assert.Equal(string.Empty, anonymized.PasswordHash);
        Assert.False(anonymized.IsElderOwl);

        Assert.Empty(await db.Posts.ToListAsync());
        Assert.Empty(await db.Comments.ToListAsync());
        Assert.True((await db.Posts.IgnoreQueryFilters().SingleAsync(p => p.Id == post.Id)).IsDeleted);
        Assert.True((await db.Comments.IgnoreQueryFilters().SingleAsync(c => c.Id == comment.Id)).IsDeleted);

        Assert.True(revocations.IsRevoked("jti-del-1"));
        Assert.Single(fakeAuth.SignOutCalls);
    }

    [Fact]
    public async Task ToggleFollow_AndUserReadEndpoints_WorkCorrectly()
    {
        var (db, conn) = TestDbFactory.Create();
        await using var _ = db;
        await using var __ = conn;
        using var env = new TempWebHostEnvironment();

        var me = TestDbFactory.SeedUser(db, "me@test.local", "Zara", "Owl");
        var target = TestDbFactory.SeedUser(db, "target@test.local", "Adam", "Night");

        var category = new Category { Name = "General" };
        db.Categories.Add(category);
        var community = new Community { Name = "Stargazers", CreatorId = target.Id, Category = category, Image = "/avatar.png" };
        community.Members.Add(target);
        db.Communities.Add(community);
        var post = new Post { Title = "Stars", Text = "Look up", Type = PostType.Text, AuthorId = target.Id, CreatedAt = DateTime.UtcNow };
        db.Posts.Add(post);
        await db.SaveChangesAsync();

        var controller = new UsersController(db, new ImageService(env), new PasswordHasher<ApplicationUser>(), new SessionRevocationService());
        ControllerTestHelper.SetUser(controller, me.Id);

        // Cannot follow self
        Assert.IsType<BadRequestObjectResult>(await controller.ToggleFollow(me.Id));

        // Follow
        var followOn = Assert.IsType<OkObjectResult>(await controller.ToggleFollow(target.Id));
        Assert.Contains("isFollowing = True", followOn.Value!.ToString());
        Assert.Contains("followersCount = 1", followOn.Value!.ToString());

        db.ChangeTracker.Clear();
        var userOk = Assert.IsType<OkObjectResult>(await controller.GetUser(target.Id));
        var userDto = Assert.IsType<UserDto>(userOk.Value);
        Assert.True(userDto.IsFollowing);
        Assert.Equal(1, userDto.FollowersCount);

        // Unfollow
        db.ChangeTracker.Clear();
        var followOff = Assert.IsType<OkObjectResult>(await controller.ToggleFollow(target.Id));
        Assert.Contains("isFollowing = False", followOff.Value!.ToString());
        Assert.Contains("followersCount = 0", followOff.Value!.ToString());

        // GetUsers ordered by FirstName (pass null name because ILike is PostgreSQL-only)
        var listOk = Assert.IsType<OkObjectResult>(await controller.GetUsers(name: null));
        var list = Assert.IsType<List<UserDto>>(listOk.Value);
        Assert.Equal(2, list.Count);
        Assert.Equal("Adam", list[0].FirstName);
        Assert.Equal("Zara", list[1].FirstName);

        // GetUserPosts & GetUserCommunities
        var postsOk = Assert.IsType<OkObjectResult>(await controller.GetUserPosts(target.Id));
        var posts = Assert.IsType<List<PostDto>>(postsOk.Value);
        Assert.Single(posts);
        Assert.Equal("Stars", posts[0].Title);

        var commsOk = Assert.IsType<OkObjectResult>(await controller.GetUserCommunities(target.Id));
        var comms = Assert.IsType<List<CommunitySummaryDto>>(commsOk.Value);
        Assert.Single(comms);
        Assert.Equal("Stargazers", comms[0].Name);
    }
}
