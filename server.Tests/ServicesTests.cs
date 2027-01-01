using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.SignalR;
using server.Services;

namespace server.Tests;

public class ServicesTests
{
    [Fact]
    public void SessionRevocationService_RevokesAndChecksToken()
    {
        var service = new SessionRevocationService();
        Assert.False(service.IsRevoked(null));
        Assert.False(service.IsRevoked("   "));
        Assert.False(service.IsRevoked("unknown-jti"));

        service.Revoke("jti-1", DateTime.UtcNow.AddMinutes(10));
        Assert.True(service.IsRevoked("jti-1"));
        Assert.False(service.IsRevoked("jti-2"));
    }

    [Fact]
    public void SessionRevocationService_PrunesExpiredToken()
    {
        var service = new SessionRevocationService();
        service.Revoke("expired-jti", DateTime.UtcNow.AddSeconds(-1));
        Assert.False(service.IsRevoked("expired-jti"));
    }

    [Fact]
    public void SubUserIdProvider_ReturnsSubClaimOrNull()
    {
        var provider = new SubUserIdProvider();

        var withSub = CreateHubContext(new ClaimsPrincipal(
            new ClaimsIdentity([new Claim("sub", "user-123")])));
        Assert.Equal("user-123", provider.GetUserId(withSub));

        var withoutSub = CreateHubContext(new ClaimsPrincipal(new ClaimsIdentity()));
        Assert.Null(provider.GetUserId(withoutSub));
    }

    [Fact]
    public async Task ChannelService_CreateDirectChannel_IsIdempotent()
    {
        var (db, conn) = TestDbFactory.Create();
        await using var _ = db;
        await using var __ = conn;

        var u1 = TestDbFactory.SeedUser(db, "u1@test.local", "One", "User");
        var u2 = TestDbFactory.SeedUser(db, "u2@test.local", "Two", "User");

        var service = new ChannelService(db);
        await service.CreateDirectChannelAsync(u1.Id, u2.Id);
        await service.CreateDirectChannelAsync(u1.Id, u2.Id);
        await service.CreateDirectChannelAsync(u2.Id, u1.Id);

        Assert.Equal(1, db.Channels.Count());
        var channel = db.Channels.Single();
        Assert.Equal(ChannelType.DIRECT, channel.Type);
        Assert.Equal(2, db.ChannelParticipants.Count(cp => cp.ChannelId == channel.Id));
    }

    [Fact]
    public void ImageService_ValidateImages_EnforcesLimitsAndTypes()
    {
        using var env = new TempWebHostEnvironment();
        var service = new ImageService(env);

        var valid = TestFormFileHelper.CreatePngFile();
        service.ValidateImages([valid]);

        var empty = TestFormFileHelper.CreateRawFile([], "empty.png", "image/png");
        Assert.Throws<InvalidOperationException>(() => service.ValidateImages([empty]));

        var svg = TestFormFileHelper.CreateRawFile("<svg/>"u8.ToArray(), "bad.svg", "image/svg+xml");
        Assert.Throws<InvalidOperationException>(() => service.ValidateImages([svg]));

        var oversized = TestFormFileHelper.CreateRawFile(new byte[8 * 1024 * 1024 + 1], "big.png", "image/png");
        Assert.Throws<InvalidOperationException>(() => service.ValidateImages([oversized]));

        var tooMany = Enumerable.Range(0, 11).Select(i => TestFormFileHelper.CreatePngFile($"p{i}.png")).ToList();
        Assert.Throws<InvalidOperationException>(() => service.ValidateImages(tooMany));
    }

    [Fact]
    public async Task ImageService_SaveAndDeleteImage_WorksAndBlocksTraversal()
    {
        using var env = new TempWebHostEnvironment();
        var service = new ImageService(env);

        var png = TestFormFileHelper.CreatePngFile("sample.png", 4, 4);
        var url = await service.SaveImageAsync(png, "posts");
        Assert.StartsWith("/uploads/posts/", url);
        Assert.EndsWith(".webp", url);

        var expectedPath = Path.Combine(env.WebRootPath, url.TrimStart('/').Replace('/', Path.DirectorySeparatorChar));
        Assert.True(File.Exists(expectedPath));

        service.DeleteImage(url);
        Assert.False(File.Exists(expectedPath));

        await Assert.ThrowsAsync<InvalidOperationException>(() => service.SaveImageAsync(png, "../evil"));
        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            service.SaveImageAsync(TestFormFileHelper.CreateRawFile([], "empty.png", "image/png"), "posts"));
        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            service.SaveImageAsync(TestFormFileHelper.CreateRawFile("not-an-image"u8.ToArray(), "bad.png", "image/png"), "posts"));

        // Safe no-ops for traversal / non-upload URLs
        service.DeleteImage("/../../etc/passwd");
        service.DeleteImage("/avatar.png");
        service.DeleteImage("");
    }

    private static HubConnectionContext CreateHubContext(ClaimsPrincipal user)
    {
        var httpContext = new DefaultHttpContext { User = user };
        var conn = new TestHubCallerContext(user);
        return new HubConnectionContext(
            new FakeConnectionContext(httpContext, user),
            new HubConnectionContextOptions(),
            Microsoft.Extensions.Logging.Abstractions.NullLoggerFactory.Instance);
    }

    private sealed class TestHubCallerContext(ClaimsPrincipal user)
    {
        public ClaimsPrincipal User => user;
    }

    private sealed class FakeConnectionContext : Microsoft.AspNetCore.Connections.ConnectionContext
    {
        private readonly Microsoft.AspNetCore.Http.Features.FeatureCollection _features = new();

        public FakeConnectionContext(HttpContext httpContext, ClaimsPrincipal user)
        {
            _features.Set<Microsoft.AspNetCore.Http.Connections.Features.IHttpContextFeature>(
                new FakeHttpContextFeature(httpContext));
            _features.Set<Microsoft.AspNetCore.Connections.Features.IConnectionUserFeature>(
                new FakeUserFeature(user));
        }

        public override string ConnectionId { get; set; } = "conn-1";
        public override Microsoft.AspNetCore.Http.Features.IFeatureCollection Features => _features;
        public override IDictionary<object, object?> Items { get; set; } = new Dictionary<object, object?>();
        public override System.IO.Pipelines.IDuplexPipe Transport { get; set; } = null!;

        private sealed class FakeHttpContextFeature(HttpContext ctx)
            : Microsoft.AspNetCore.Http.Connections.Features.IHttpContextFeature
        {
            public HttpContext? HttpContext { get; set; } = ctx;
        }

        private sealed class FakeUserFeature(ClaimsPrincipal user)
            : Microsoft.AspNetCore.Connections.Features.IConnectionUserFeature
        {
            public ClaimsPrincipal? User { get; set; } = user;
        }
    }
}
