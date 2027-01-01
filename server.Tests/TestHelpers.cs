using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.FileProviders;
using SixLabors.ImageSharp;
using SixLabors.ImageSharp.PixelFormats;
using server.Models;

namespace server.Tests;

public static class TestDbFactory
{
    public static (AppDbContext Db, SqliteConnection Connection) Create()
    {
        var connection = new SqliteConnection("DataSource=:memory:");
        connection.Open();

        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite(connection)
            .Options;

        var db = new AppDbContext(options);
        db.Database.EnsureCreated();
        return (db, connection);
    }

    public static ApplicationUser SeedUser(
        AppDbContext db,
        string email = "user@twilight.local",
        string firstName = "Test",
        string lastName = "User",
        bool isElderOwl = false,
        string password = "Password123!")
    {
        var hasher = new PasswordHasher<ApplicationUser>();
        var user = new ApplicationUser
        {
            Id = Guid.NewGuid().ToString(),
            Email = email.ToLowerInvariant(),
            FirstName = firstName,
            LastName = lastName,
            Avatar = "/avatar.png",
            IsElderOwl = isElderOwl,
            CreatedAt = DateTime.UtcNow,
        };
        user.PasswordHash = hasher.HashPassword(user, password);
        db.Users.Add(user);
        db.SaveChanges();
        return user;
    }
}

public sealed class FakeAuthenticationService : IAuthenticationService
{
    public List<ClaimsPrincipal> SignInCalls { get; } = [];
    public List<string?> SignOutCalls { get; } = [];

    public Task<AuthenticateResult> AuthenticateAsync(HttpContext context, string? scheme) =>
        Task.FromResult(AuthenticateResult.NoResult());

    public Task ChallengeAsync(HttpContext context, string? scheme, AuthenticationProperties? properties) =>
        Task.CompletedTask;

    public Task ForbidAsync(HttpContext context, string? scheme, AuthenticationProperties? properties) =>
        Task.CompletedTask;

    public Task SignInAsync(HttpContext context, string? scheme, ClaimsPrincipal principal, AuthenticationProperties? properties)
    {
        SignInCalls.Add(principal);
        return Task.CompletedTask;
    }

    public Task SignOutAsync(HttpContext context, string? scheme, AuthenticationProperties? properties)
    {
        SignOutCalls.Add(scheme);
        return Task.CompletedTask;
    }
}

public static class ControllerTestHelper
{
    public static FakeAuthenticationService SetUser(
        ControllerBase controller,
        string? userId,
        bool isElderOwl = false,
        string? jti = null,
        FakeAuthenticationService? authService = null)
    {
        var fakeAuth = authService ?? new FakeAuthenticationService();
        var services = new ServiceCollection()
            .AddSingleton<IAuthenticationService>(fakeAuth)
            .BuildServiceProvider();

        ClaimsPrincipal principal;
        if (string.IsNullOrEmpty(userId))
        {
            principal = new ClaimsPrincipal(new ClaimsIdentity());
        }
        else
        {
            var claims = new List<Claim>
            {
                new("sub", userId),
                new("jti", jti ?? Guid.NewGuid().ToString("N")),
            };
            if (isElderOwl)
            {
                claims.Add(new Claim("roles", "ElderOwl"));
            }

            var identity = new ClaimsIdentity(
                claims,
                CookieAuthenticationDefaults.AuthenticationScheme,
                nameType: "name",
                roleType: "roles");
            principal = new ClaimsPrincipal(identity);
        }

        var httpContext = new DefaultHttpContext
        {
            RequestServices = services,
            User = principal,
        };

        controller.ControllerContext = new ControllerContext
        {
            HttpContext = httpContext,
        };

        return fakeAuth;
    }
}

public sealed class FakeHubContext<THub> : IHubContext<THub> where THub : Hub
{
    public List<(string Target, string Method, object?[] Args)> SentMessages { get; } = [];
    public IHubClients Clients { get; }
    public IGroupManager Groups { get; } = new NoOpGroupManager();

    public FakeHubContext()
    {
        Clients = new RecordingHubClients(SentMessages);
    }

    private sealed class RecordingHubClients(List<(string Target, string Method, object?[] Args)> log) : IHubClients
    {
        public IClientProxy All => new RecordingProxy("all", log);
        public IClientProxy AllExcept(IReadOnlyList<string> excludedConnectionIds) => new RecordingProxy("all-except", log);
        public IClientProxy Client(string connectionId) => new RecordingProxy($"client:{connectionId}", log);
        public IClientProxy Clients(IReadOnlyList<string> connectionIds) => new RecordingProxy("clients", log);
        public IClientProxy Group(string groupName) => new RecordingProxy($"group:{groupName}", log);
        public IClientProxy GroupExcept(string groupName, IReadOnlyList<string> excludedConnectionIds) => new RecordingProxy($"group-except:{groupName}", log);
        public IClientProxy Groups(IReadOnlyList<string> groupNames) => new RecordingProxy("groups", log);
        public IClientProxy User(string userId) => new RecordingProxy($"user:{userId}", log);
        public IClientProxy Users(IReadOnlyList<string> userIds) => new RecordingProxy("users", log);
    }

    private sealed class RecordingProxy(string target, List<(string Target, string Method, object?[] Args)> log) : IClientProxy
    {
        public Task SendCoreAsync(string method, object?[] args, CancellationToken cancellationToken = default)
        {
            log.Add((target, method, args));
            return Task.CompletedTask;
        }
    }

    private sealed class NoOpGroupManager : IGroupManager
    {
        public Task AddToGroupAsync(string connectionId, string groupName, CancellationToken cancellationToken = default) =>
            Task.CompletedTask;

        public Task RemoveFromGroupAsync(string connectionId, string groupName, CancellationToken cancellationToken = default) =>
            Task.CompletedTask;
    }
}

public sealed class TempWebHostEnvironment : IWebHostEnvironment, IDisposable
{
    public string ContentRootPath { get; set; }
    public string WebRootPath { get; set; }
    public string EnvironmentName { get; set; } = "Development";
    public string ApplicationName { get; set; } = "server.Tests";
    public IFileProvider WebRootFileProvider { get; set; }
    public IFileProvider ContentRootFileProvider { get; set; }

    public TempWebHostEnvironment()
    {
        ContentRootPath = Path.Combine(Path.GetTempPath(), $"twilight-tests-{Guid.NewGuid():N}");
        WebRootPath = Path.Combine(ContentRootPath, "wwwroot");
        Directory.CreateDirectory(WebRootPath);
        WebRootFileProvider = new NullFileProvider();
        ContentRootFileProvider = new NullFileProvider();
    }

    public void Dispose()
    {
        if (Directory.Exists(ContentRootPath))
        {
            Directory.Delete(ContentRootPath, recursive: true);
        }
    }
}

public static class TestFormFileHelper
{
    public static IFormFile CreatePngFile(string fileName = "test.png", int width = 2, int height = 2)
    {
        using var img = new Image<Rgba32>(width, height);
        var ms = new MemoryStream();
        img.SaveAsPng(ms);
        ms.Position = 0;

        return new FormFile(ms, 0, ms.Length, "images", fileName)
        {
            Headers = new HeaderDictionary(),
            ContentType = "image/png",
        };
    }

    public static IFormFile CreateRawFile(byte[] bytes, string fileName, string contentType)
    {
        var ms = new MemoryStream(bytes);
        return new FormFile(ms, 0, ms.Length, "images", fileName)
        {
            Headers = new HeaderDictionary(),
            ContentType = contentType,
        };
    }
}
