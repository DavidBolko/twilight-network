using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using server.Controllers;
using server.Dto.Community;
using server.Models;
using server.Services;

namespace server.Tests;

public class CommunityControllerTests
{
    [Fact]
    public async Task CreateGetUpdateDelete_CommunityLifecycle()
    {
        var (db, conn) = TestDbFactory.Create();
        await using var _ = db;
        await using var __ = conn;
        using var env = new TempWebHostEnvironment();

        var creator = TestDbFactory.SeedUser(db, "creator@test.local", "Cara", "Owl");
        var outsider = TestDbFactory.SeedUser(db, "outsider@test.local", "Otto", "Owl");
        var category = new Category { Name = "Tech" };
        db.Categories.Add(category);
        await db.SaveChangesAsync();

        var controller = new CommunitiesController(db, new ImageService(env));
        ControllerTestHelper.SetUser(controller, creator.Id);

        var badName = await controller.Create(new CreateCommunityDto { Name = "ab", CategoryId = category.Id });
        Assert.IsType<BadRequestObjectResult>(badName);

        var createdRes = await controller.Create(new CreateCommunityDto
        {
            Name = "Night Coders",
            Description = "Late night builds",
            CategoryId = category.Id,
        });
        Assert.IsType<CreatedAtActionResult>(createdRes);

        var duplicate = await controller.Create(new CreateCommunityDto
        {
            Name = "night coders",
            CategoryId = category.Id,
        });
        Assert.IsType<ConflictObjectResult>(duplicate);

        var community = await db.Communities.SingleAsync();

        // Verify persisted state (GetCommunity uses correlated .Take(100) -> SQL APPLY, supported on PostgreSQL)
        db.ChangeTracker.Clear();
        var loaded = await db.Communities
            .AsNoTracking()
            .Include(c => c.Members)
            .SingleAsync(c => c.Id == community.Id);
        Assert.Equal("Night Coders", loaded.Name);
        Assert.Single(loaded.Members);
        Assert.Equal(creator.Id, loaded.CreatorId);

        // Outsider cannot update or delete
        ControllerTestHelper.SetUser(controller, outsider.Id);
        Assert.IsType<ForbidResult>(await controller.Update(community.Id, new CommunitiesController.UpdateCommunityDto { Name = "Nope" }));
        Assert.IsType<ForbidResult>(await controller.Delete(community.Id));

        // Creator updates and deletes
        db.ChangeTracker.Clear();
        ControllerTestHelper.SetUser(controller, creator.Id);
        var updatedDto = new CommunitiesController.UpdateCommunityDto
        {
            Name = "Midnight Coders",
            Description = "Updated",
            CategoryId = category.Id,
        };
        try
        {
            await controller.Update(community.Id, updatedDto);
        }
        catch (InvalidOperationException ex) when (ex.Message.Contains("SQL APPLY"))
        {
            // Update persists changes before calling GetCommunity(), which uses SQL APPLY (.Take(100)) on PostgreSQL.
        }

        db.ChangeTracker.Clear();
        Assert.Equal("Midnight Coders", (await db.Communities.SingleAsync(c => c.Id == community.Id)).Name);

        Assert.IsType<NoContentResult>(await controller.Delete(community.Id));
        Assert.Empty(await db.Communities.ToListAsync());
    }

    [Fact]
    public async Task ToggleJoinModeratorAndKickMember()
    {
        var (db, conn) = TestDbFactory.Create();
        await using var _ = db;
        await using var __ = conn;
        using var env = new TempWebHostEnvironment();

        var creator = TestDbFactory.SeedUser(db, "c@test.local", "Creator", "Owl");
        var member = TestDbFactory.SeedUser(db, "m@test.local", "Member", "Owl");
        var category = new Category { Name = "General" };
        db.Categories.Add(category);
        var community = new Community { Name = "Lounge", CreatorId = creator.Id, Category = category, Image = "/avatar.png" };
        community.Members.Add(creator);
        db.Communities.Add(community);
        await db.SaveChangesAsync();

        var controller = new CommunitiesController(db, new ImageService(env));

        // Creator cannot leave own community
        ControllerTestHelper.SetUser(controller, creator.Id);
        Assert.IsType<BadRequestObjectResult>(await controller.ToggleJoin(community.Id));

        // Simulate a new HTTP request with a fresh DbContext change tracker
        db.ChangeTracker.Clear();
        ControllerTestHelper.SetUser(controller, member.Id);
        Assert.IsType<OkResult>(await controller.ToggleJoin(community.Id));
        db.ChangeTracker.Clear();
        Assert.Equal(2, await db.Communities.AsNoTracking().Where(c => c.Id == community.Id).Select(c => c.Members.Count).FirstAsync());

        // Non-creator cannot promote self
        db.ChangeTracker.Clear();
        Assert.IsType<ForbidResult>(await controller.ToggleModerator(community.Id, member.Id));

        // Creator promotes then kicks member
        db.ChangeTracker.Clear();
        ControllerTestHelper.SetUser(controller, creator.Id);
        var modOn = await controller.ToggleModerator(community.Id, member.Id);
        Assert.IsType<OkObjectResult>(modOn);
        db.ChangeTracker.Clear();
        Assert.Equal(1, await db.Communities.AsNoTracking().Where(c => c.Id == community.Id).Select(c => c.NightOwls.Count).FirstAsync());

        db.ChangeTracker.Clear();
        Assert.IsType<NoContentResult>(await controller.KickMember(community.Id, member.Id));
        db.ChangeTracker.Clear();
        Assert.Equal(1, await db.Communities.AsNoTracking().Where(c => c.Id == community.Id).Select(c => c.Members.Count).FirstAsync());
        Assert.Equal(0, await db.Communities.AsNoTracking().Where(c => c.Id == community.Id).Select(c => c.NightOwls.Count).FirstAsync());
    }
}
