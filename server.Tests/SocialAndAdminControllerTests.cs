using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using server.Models;

namespace server.Tests;

public class SocialAndAdminControllerTests
{
    [Fact]
    public async Task FriendshipController_FullWorkflow()
    {
        var (db, conn) = TestDbFactory.Create();
        await using var _ = db;
        await using var __ = conn;

        var u1 = TestDbFactory.SeedUser(db, "u1@test.local", "Alice", "Owl");
        var u2 = TestDbFactory.SeedUser(db, "u2@test.local", "Bob", "Owl");
        var hub = new FakeHubContext<NotificationHub>();
        var channelService = new ChannelService(db);

        var controller = new FriendshipController(db, hub, channelService);

        // Self request fails
        ControllerTestHelper.SetUser(controller, u1.Id);
        Assert.IsType<BadRequestObjectResult>(await controller.SendRequest(u1.Id));

        // Send request creates Pending friendship + notification
        Assert.IsType<OkResult>(await controller.SendRequest(u2.Id));
        Assert.Single(hub.SentMessages);

        var sentStatus = Assert.IsType<OkObjectResult>(await controller.GetFriendshipStatus(u2.Id));
        Assert.Contains("pending_sent", sentStatus.Value!.ToString());

        // Addressee sees pending_received and accepts -> creates DIRECT channel
        ControllerTestHelper.SetUser(controller, u2.Id);
        var recvStatus = Assert.IsType<OkObjectResult>(await controller.GetFriendshipStatus(u1.Id));
        Assert.Contains("pending_received", recvStatus.Value!.ToString());

        var friendship = await db.Friendships.SingleAsync();
        Assert.IsType<OkResult>(await controller.AcceptRequest(friendship.Id));

        Assert.Equal(1, await db.Channels.CountAsync());
        var acceptedStatus = Assert.IsType<OkObjectResult>(await controller.GetFriendshipStatus(u1.Id));
        Assert.Contains("accepted", acceptedStatus.Value!.ToString());

        // Block & unblock
        Assert.IsType<OkResult>(await controller.BlockUser(u1.Id));
        var blockedByMe = Assert.IsType<OkObjectResult>(await controller.GetFriendshipStatus(u1.Id));
        Assert.Contains("blocked_by_me", blockedByMe.Value!.ToString());

        ControllerTestHelper.SetUser(controller, u1.Id);
        var blockedByOther = Assert.IsType<OkObjectResult>(await controller.GetFriendshipStatus(u2.Id));
        Assert.Contains("blocked_by_other", blockedByOther.Value!.ToString());
        Assert.IsType<ForbidResult>(await controller.UnblockUser(u2.Id));

        ControllerTestHelper.SetUser(controller, u2.Id);
        Assert.IsType<NoContentResult>(await controller.UnblockUser(u1.Id));
    }

    [Fact]
    public async Task NotificationsController_GetsAndMarksAllRead()
    {
        var (db, conn) = TestDbFactory.Create();
        await using var _ = db;
        await using var __ = conn;

        var u1 = TestDbFactory.SeedUser(db, "n1@test.local", "One", "Owl");
        var u2 = TestDbFactory.SeedUser(db, "n2@test.local", "Two", "Owl");
        db.Notifications.AddRange(
            new Notification { UserId = u1.Id, ActorId = u2.Id, Type = NotificationType.PostLiked, IsRead = false },
            new Notification { UserId = u1.Id, ActorId = u2.Id, Type = NotificationType.PostComment, IsRead = false },
            new Notification { UserId = u2.Id, ActorId = u1.Id, Type = NotificationType.PostLiked, IsRead = false }
        );
        await db.SaveChangesAsync();

        var controller = new NotificationsController(db);
        ControllerTestHelper.SetUser(controller, u1.Id);

        var ok = Assert.IsType<OkObjectResult>(await controller.GetNotifications());
        var list = Assert.IsType<List<NotificationDto>>(ok.Value);
        Assert.Equal(2, list.Count);

        Assert.IsType<OkResult>(await controller.MarkAllAsRead());
        Assert.Equal(0, await db.Notifications.CountAsync(n => n.UserId == u1.Id && !n.IsRead));
        Assert.Equal(1, await db.Notifications.CountAsync(n => n.UserId == u2.Id && !n.IsRead));
    }

    [Fact]
    public async Task AdminController_StatsUsersAndElderOwlToggle()
    {
        var (db, conn) = TestDbFactory.Create();
        await using var _ = db;
        await using var __ = conn;

        var admin = TestDbFactory.SeedUser(db, "adm@test.local", "Elder", "Owl", isElderOwl: true);
        var member = TestDbFactory.SeedUser(db, "mem@test.local", "Night", "Owl", isElderOwl: false);

        var controller = new AdminController(db);
        ControllerTestHelper.SetUser(controller, admin.Id, isElderOwl: true);

        var statsRes = Assert.IsType<OkObjectResult>(await controller.GetStats());
        Assert.Contains("usersCount = 2", statsRes.Value!.ToString());

        Assert.IsType<OkObjectResult>(await controller.GetUsers(q: null));
        Assert.IsType<OkObjectResult>(await controller.GetCommunities(q: null));

        // Cannot revoke self
        Assert.IsType<BadRequestObjectResult>(await controller.ToggleElderOwl(admin.Id));

        // Promote then revoke member
        Assert.IsType<OkObjectResult>(await controller.ToggleElderOwl(member.Id));
        Assert.True((await db.Users.FindAsync(member.Id))!.IsElderOwl);
        Assert.IsType<OkObjectResult>(await controller.ToggleElderOwl(member.Id));
        Assert.False((await db.Users.FindAsync(member.Id))!.IsElderOwl);
    }

    [Fact]
    public async Task CategoriesController_CrudAndNullifiesCommunities()
    {
        var (db, conn) = TestDbFactory.Create();
        await using var _ = db;
        await using var __ = conn;

        var owner = TestDbFactory.SeedUser(db, "owner@test.local", "Owner", "Owl", isElderOwl: true);
        var controller = new CategoriesController(db);
        ControllerTestHelper.SetUser(controller, owner.Id, isElderOwl: true);

        Assert.IsType<BadRequestObjectResult>(await controller.CreateCategory(new CategoryUpsertDto { Name = "a" }));

        var created = Assert.IsType<ObjectResult>(await controller.CreateCategory(new CategoryUpsertDto { Name = "Music" }));
        Assert.Equal(201, created.StatusCode);

        Assert.IsType<ConflictObjectResult>(await controller.CreateCategory(new CategoryUpsertDto { Name = "music" }));

        var cat = await db.Categories.SingleAsync();
        db.Communities.Add(new Community { Name = "Synthwave", CreatorId = owner.Id, CategoryId = cat.Id, Image = "/avatar.png" });
        await db.SaveChangesAsync();

        Assert.IsType<OkObjectResult>(await controller.UpdateCategory(cat.Id, new CategoryUpsertDto { Name = "Electronic" }));
        Assert.Equal("Electronic", (await db.Categories.SingleAsync()).Name);

        Assert.IsType<NoContentResult>(await controller.DeleteCategory(cat.Id));
        Assert.Empty(await db.Categories.ToListAsync());
        Assert.Null((await db.Communities.SingleAsync()).CategoryId);
    }
}
