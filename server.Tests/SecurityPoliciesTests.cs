using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using server.Services;

namespace server.Tests;

public class SecurityPoliciesTests
{
    [Fact]
    public async Task CsrfMiddleware_AllowsSafeMethodsHubsAndValidHeader()
    {
        var cases = new[]
        {
            (Method: HttpMethods.Get, Path: "/posts", HasCookie: true, HasHeader: false),
            (Method: HttpMethods.Post, Path: "/hubs/chat", HasCookie: true, HasHeader: false),
            (Method: HttpMethods.Post, Path: "/auth/login", HasCookie: false, HasHeader: true),
            (Method: HttpMethods.Post, Path: "/posts", HasCookie: false, HasHeader: false),
        };

        foreach (var c in cases)
        {
            var ctx = new DefaultHttpContext();
            ctx.Request.Method = c.Method;
            ctx.Request.Path = c.Path;
            ctx.Response.Body = new MemoryStream();
            if (c.HasCookie)
                ctx.Request.Headers.Cookie = "twilight_session=abc";
            if (c.HasHeader)
                ctx.Request.Headers["X-Requested-With"] = "XMLHttpRequest";

            var called = false;
            await CsrfMiddleware.InvokeAsync(ctx, _ =>
            {
                called = true;
                return Task.CompletedTask;
            });

            Assert.True(called, $"Expected next() for {c.Method} {c.Path}");
            Assert.Equal(StatusCodes.Status200OK, ctx.Response.StatusCode);
        }
    }

    [Fact]
    public async Task CsrfMiddleware_BlocksStateChangingAuthAndCookieRequestsWithoutHeader()
    {
        var cases = new[]
        {
            (Method: HttpMethods.Post, Path: "/auth/login", HasCookie: false),
            (Method: HttpMethods.Delete, Path: "/posts/1", HasCookie: true),
        };

        foreach (var c in cases)
        {
            var ctx = new DefaultHttpContext();
            ctx.Request.Method = c.Method;
            ctx.Request.Path = c.Path;
            ctx.Response.Body = new MemoryStream();
            if (c.HasCookie)
                ctx.Request.Headers.Cookie = "twilight_session=abc";

            var called = false;
            await CsrfMiddleware.InvokeAsync(ctx, _ =>
            {
                called = true;
                return Task.CompletedTask;
            });

            Assert.False(called, $"Expected 403 for {c.Method} {c.Path}");
            Assert.Equal(StatusCodes.Status403Forbidden, ctx.Response.StatusCode);
        }
    }

    [Fact]
    public async Task SessionCookieEvents_ValidatesAndRejectsRevokedExpiredDeletedAndRoleChangedPrincipals()
    {
        var (db, conn) = TestDbFactory.Create();
        await using var _ = db;
        await using var __ = conn;

        var user = TestDbFactory.SeedUser(db, "cookie@test.local", "Cookie", "Owl", isElderOwl: false);
        var revocations = new SessionRevocationService();
        revocations.Revoke("jti-revoked", DateTime.UtcNow.AddMinutes(5));

        var auth = new FakeAuthenticationService();
        var services = new ServiceCollection()
            .AddSingleton(db)
            .AddSingleton(revocations)
            .AddSingleton<IAuthenticationService>(auth)
            .BuildServiceProvider();

        static ClaimsPrincipal MakePrincipal(string? sub, string jti, bool elderOwl = false)
        {
            var claims = new List<Claim> { new("jti", jti) };
            if (sub != null) claims.Add(new Claim("sub", sub));
            if (elderOwl) claims.Add(new Claim("roles", "ElderOwl"));
            return new ClaimsPrincipal(new ClaimsIdentity(
                claims,
                CookieAuthenticationDefaults.AuthenticationScheme,
                nameType: "name",
                roleType: "roles"));
        }

        CookieValidatePrincipalContext MakeCtx(ClaimsPrincipal principal, DateTimeOffset? issuedUtc = null)
        {
            var httpContext = new DefaultHttpContext { RequestServices = services };
            var scheme = new AuthenticationScheme(
                CookieAuthenticationDefaults.AuthenticationScheme,
                null,
                typeof(CookieAuthenticationHandler));
            var ticket = new AuthenticationTicket(
                principal,
                new AuthenticationProperties { IssuedUtc = issuedUtc ?? DateTimeOffset.UtcNow },
                CookieAuthenticationDefaults.AuthenticationScheme);
            return new CookieValidatePrincipalContext(httpContext, scheme, new CookieAuthenticationOptions(), ticket);
        }

        // 1. Valid principal stays accepted
        var validCtx = MakeCtx(MakePrincipal(user.Id, "jti-ok"));
        await SessionCookieEvents.ValidatePrincipalAsync(validCtx);
        Assert.NotNull(validCtx.Principal);
        Assert.Empty(auth.SignOutCalls);

        // 2. Revoked jti rejected + signed out
        var revokedCtx = MakeCtx(MakePrincipal(user.Id, "jti-revoked"));
        await SessionCookieEvents.ValidatePrincipalAsync(revokedCtx);
        Assert.Null(revokedCtx.Principal);
        Assert.Single(auth.SignOutCalls);

        // 3. IssuedUtc > 30 days rejected + signed out
        var expiredCtx = MakeCtx(MakePrincipal(user.Id, "jti-old"), DateTimeOffset.UtcNow.AddDays(-31));
        await SessionCookieEvents.ValidatePrincipalAsync(expiredCtx);
        Assert.Null(expiredCtx.Principal);
        Assert.Equal(2, auth.SignOutCalls.Count);

        // 4. Missing sub rejected + signed out
        var noSubCtx = MakeCtx(MakePrincipal(null, "jti-nosub"));
        await SessionCookieEvents.ValidatePrincipalAsync(noSubCtx);
        Assert.Null(noSubCtx.Principal);
        Assert.Equal(3, auth.SignOutCalls.Count);

        // 5. Missing user rejected + signed out
        var missingUserCtx = MakeCtx(MakePrincipal(Guid.NewGuid().ToString(), "jti-missing"));
        await SessionCookieEvents.ValidatePrincipalAsync(missingUserCtx);
        Assert.Null(missingUserCtx.Principal);
        Assert.Equal(4, auth.SignOutCalls.Count);

        // 6. Role drift (ElderOwl claim vs false in DB) rejected + signed out
        var roleDriftCtx = MakeCtx(MakePrincipal(user.Id, "jti-drift", elderOwl: true));
        await SessionCookieEvents.ValidatePrincipalAsync(roleDriftCtx);
        Assert.Null(roleDriftCtx.Principal);
        Assert.Equal(5, auth.SignOutCalls.Count);
    }
}
