using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using server.Dto.Auth;
using server.Models;
using server.Services;

namespace server.Controllers;

[ApiController]
[Route("auth")]
public class AuthController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly IPasswordHasher<ApplicationUser> _passwordHasher;
    private readonly SessionRevocationService _revocationService;

    public AuthController(
        AppDbContext context,
        IPasswordHasher<ApplicationUser> passwordHasher,
        SessionRevocationService revocationService)
    {
        _context = context;
        _passwordHasher = passwordHasher;
        _revocationService = revocationService;
    }

    [HttpPost("register")]
    [EnableRateLimiting("auth")]
    public async Task<IActionResult> Register([FromBody] RegisterDto dto)
    {
        var email = dto.Email.Trim().ToLowerInvariant();
        var firstName = dto.FirstName.Trim();
        var lastName = dto.LastName.Trim();

        if (string.IsNullOrEmpty(firstName) || string.IsNullOrEmpty(lastName))
            return BadRequest(new { message = "First name and last name are required." });

        var exists = await _context.Users
            .AsNoTracking()
            .AnyAsync(u => u.Email != null && u.Email.ToLower() == email);

        if (exists)
            return Conflict(new { message = "An account with this email already exists." });

        var user = new ApplicationUser
        {
            Id = Guid.NewGuid().ToString(),
            Email = email,
            FirstName = firstName,
            LastName = lastName,
            Avatar = "/avatar.png",
            CreatedAt = DateTime.UtcNow,
        };

        user.PasswordHash = _passwordHasher.HashPassword(user, dto.Password);
        _context.Users.Add(user);

        try
        {
            await _context.SaveChangesAsync();
        }
        catch (DbUpdateException)
        {
            return Conflict(new { message = "An account with this email already exists." });
        }

        await SignInCookieAsync(user);

        return StatusCode(StatusCodes.Status201Created, ToCurrentUserDto(user));
    }

    [HttpPost("login")]
    [EnableRateLimiting("auth")]
    public async Task<IActionResult> Login([FromBody] LoginDto dto)
    {
        var email = dto.Email.Trim().ToLowerInvariant();

        var user = await _context.Users
            .FirstOrDefaultAsync(u => u.Email != null && u.Email.ToLower() == email);

        if (user == null || string.IsNullOrEmpty(user.PasswordHash))
            return Unauthorized(new { message = "Invalid email or password." });

        var result = _passwordHasher.VerifyHashedPassword(user, user.PasswordHash, dto.Password);
        if (result == PasswordVerificationResult.Failed)
            return Unauthorized(new { message = "Invalid email or password." });

        if (result == PasswordVerificationResult.SuccessRehashNeeded)
        {
            user.PasswordHash = _passwordHasher.HashPassword(user, dto.Password);
            await _context.SaveChangesAsync();
        }

        await SignInCookieAsync(user);

        return Ok(ToCurrentUserDto(user));
    }

    [Authorize]
    [HttpPost("logout")]
    public async Task<IActionResult> Logout()
    {
        var jti = User.FindFirstValue("jti");
        if (!string.IsNullOrEmpty(jti))
        {
            _revocationService.Revoke(jti, DateTime.UtcNow.AddDays(15));
        }

        await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        return NoContent();
    }

    private async Task SignInCookieAsync(ApplicationUser user)
    {
        var fullName = $"{user.FirstName} {user.LastName}".Trim();
        var claims = new List<Claim>
        {
            new("sub", user.Id),
            new("jti", Guid.NewGuid().ToString("N")),
            new("email", user.Email ?? string.Empty),
            new("name", fullName),
        };

        if (user.IsElderOwl)
        {
            claims.Add(new Claim("roles", "ElderOwl"));
        }

        var identity = new ClaimsIdentity(
            claims,
            CookieAuthenticationDefaults.AuthenticationScheme,
            nameType: "name",
            roleType: "roles");

        await HttpContext.SignInAsync(
            CookieAuthenticationDefaults.AuthenticationScheme,
            new ClaimsPrincipal(identity),
            new AuthenticationProperties
            {
                IsPersistent = true,
                AllowRefresh = true,
            });
    }

    private static CurrentUserDto ToCurrentUserDto(ApplicationUser user) => new()
    {
        Id = user.Id,
        Email = user.Email,
        FirstName = user.FirstName,
        LastName = user.LastName,
        Avatar = user.Avatar,
        IsElderOwl = user.IsElderOwl,
    };
}
