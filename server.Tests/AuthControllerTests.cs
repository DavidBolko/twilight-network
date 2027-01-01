using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using server.Controllers;
using server.Dto.Auth;
using server.Models;
using server.Services;

namespace server.Tests;

public class AuthControllerTests
{
    [Fact]
    public async Task Register_CreatesHashedUserSignsInAndPreventsDuplicates()
    {
        var (db, conn) = TestDbFactory.Create();
        await using var _ = db;
        await using var __ = conn;

        var hasher = new PasswordHasher<ApplicationUser>();
        var revocations = new SessionRevocationService();
        var controller = new AuthController(db, hasher, revocations);
        var fakeAuth = ControllerTestHelper.SetUser(controller, null);

        var result = await controller.Register(new RegisterDto
        {
            Email = "  Alice@Example.COM  ",
            FirstName = " Alice ",
            LastName = " Owl ",
            Password = "Password123!",
        });

        var created = Assert.IsType<ObjectResult>(result);
        Assert.Equal(StatusCodes.Status201Created, created.StatusCode);
        Assert.Single(fakeAuth.SignInCalls);
        Assert.NotNull(fakeAuth.SignInCalls[0].FindFirst("sub")?.Value);

        var saved = db.Users.Single();
        Assert.Equal("alice@example.com", saved.Email);
        Assert.Equal("Alice", saved.FirstName);
        Assert.NotEqual("Password123!", saved.PasswordHash);

        var duplicate = await controller.Register(new RegisterDto
        {
            Email = "ALICE@example.com",
            FirstName = "Alice",
            LastName = "Two",
            Password = "Password123!",
        });
        Assert.IsType<ConflictObjectResult>(duplicate);
    }

    [Fact]
    public async Task Register_RejectsBlankNames()
    {
        var (db, conn) = TestDbFactory.Create();
        await using var _ = db;
        await using var __ = conn;

        var controller = new AuthController(db, new PasswordHasher<ApplicationUser>(), new SessionRevocationService());
        ControllerTestHelper.SetUser(controller, null);

        var result = await controller.Register(new RegisterDto
        {
            Email = "blank@example.com",
            FirstName = "   ",
            LastName = "User",
            Password = "Password123!",
        });

        Assert.IsType<BadRequestObjectResult>(result);
    }

    [Fact]
    public async Task Login_ValidAndInvalidCredentials_HandledCorrectly()
    {
        var (db, conn) = TestDbFactory.Create();
        await using var _ = db;
        await using var __ = conn;

        var admin = TestDbFactory.SeedUser(db, "elder@admin.com", "Elder", "Admin", isElderOwl: true, password: "Password123!");
        var controller = new AuthController(db, new PasswordHasher<ApplicationUser>(), new SessionRevocationService());
        var fakeAuth = ControllerTestHelper.SetUser(controller, null);

        var badPw = await controller.Login(new LoginDto { Email = admin.Email!, Password = "wrong" });
        Assert.IsType<UnauthorizedObjectResult>(badPw);

        var unknown = await controller.Login(new LoginDto { Email = "missing@admin.com", Password = "Password123!" });
        Assert.IsType<UnauthorizedObjectResult>(unknown);

        var ok = await controller.Login(new LoginDto { Email = "  ELDER@ADMIN.COM ", Password = "Password123!" });
        Assert.IsType<OkObjectResult>(ok);
        Assert.Single(fakeAuth.SignInCalls);
        Assert.True(fakeAuth.SignInCalls[0].IsInRole("ElderOwl"));
    }

    [Fact]
    public async Task Logout_RevokesJtiAndSignsOut()
    {
        var (db, conn) = TestDbFactory.Create();
        await using var _ = db;
        await using var __ = conn;

        var revocations = new SessionRevocationService();
        var controller = new AuthController(db, new PasswordHasher<ApplicationUser>(), revocations);
        var fakeAuth = ControllerTestHelper.SetUser(controller, "u-1", jti: "jti-logout-1");

        var result = await controller.Logout();
        Assert.IsType<NoContentResult>(result);
        Assert.True(revocations.IsRevoked("jti-logout-1"));
        Assert.Single(fakeAuth.SignOutCalls);
    }
}
