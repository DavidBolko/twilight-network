using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.EntityFrameworkCore;

namespace server.Services;

public static class CsrfMiddleware
{
    public static async Task InvokeAsync(
        HttpContext context,
        RequestDelegate next,
        string sessionCookieName = "twilight_session")
    {
        var method = context.Request.Method;
        var isStateChanging =
            HttpMethods.IsPost(method) ||
            HttpMethods.IsPut(method) ||
            HttpMethods.IsPatch(method) ||
            HttpMethods.IsDelete(method);

        var isHubPath = context.Request.Path.StartsWithSegments("/hubs", StringComparison.OrdinalIgnoreCase);

        if (isStateChanging && !isHubPath &&
            (context.Request.Cookies.ContainsKey(sessionCookieName) ||
             context.Request.Path.StartsWithSegments("/auth", StringComparison.OrdinalIgnoreCase)))
        {
            var requestedWith = context.Request.Headers["X-Requested-With"].ToString();
            if (!string.Equals(requestedWith, "XMLHttpRequest", StringComparison.OrdinalIgnoreCase))
            {
                context.Response.StatusCode = StatusCodes.Status403Forbidden;
                await context.Response.WriteAsJsonAsync(new { message = "Missing required request header." });
                return;
            }
        }

        await next(context);
    }
}

public static class SessionCookieEvents
{
    public static async Task ValidatePrincipalAsync(CookieValidatePrincipalContext ctx)
    {
        var jti = ctx.Principal?.FindFirstValue("jti");
        var revocations = ctx.HttpContext.RequestServices.GetRequiredService<SessionRevocationService>();
        if (revocations.IsRevoked(jti))
        {
            ctx.RejectPrincipal();
            await ctx.HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            return;
        }

        if (ctx.Properties.IssuedUtc.HasValue &&
            DateTimeOffset.UtcNow - ctx.Properties.IssuedUtc.Value > TimeSpan.FromDays(30))
        {
            ctx.RejectPrincipal();
            await ctx.HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            return;
        }

        var sub = ctx.Principal?.FindFirstValue("sub");
        if (string.IsNullOrEmpty(sub))
        {
            ctx.RejectPrincipal();
            await ctx.HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            return;
        }

        var db = ctx.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
        var dbUser = await db.Users
            .AsNoTracking()
            .Where(u => u.Id == sub)
            .Select(u => new { u.IsElderOwl })
            .FirstOrDefaultAsync();

        if (dbUser == null || (ctx.Principal!.IsInRole("ElderOwl") != dbUser.IsElderOwl))
        {
            ctx.RejectPrincipal();
            await ctx.HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        }
    }
}
