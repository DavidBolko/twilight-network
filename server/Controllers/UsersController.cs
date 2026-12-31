using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using server;
using server.Dto.Posts;
using server.Models;
using server.Services;

public class UpdateProfileDto
{
    [Required(ErrorMessage = "First name is required.")]
    [MaxLength(100, ErrorMessage = "First name is too long.")]
    public string FirstName { get; set; } = string.Empty;

    [Required(ErrorMessage = "Last name is required.")]
    [MaxLength(100, ErrorMessage = "Last name is too long.")]
    public string LastName { get; set; } = string.Empty;

    [MaxLength(500, ErrorMessage = "Bio cannot exceed 500 characters.")]
    public string? About { get; set; }

    public IFormFile? Avatar { get; set; }
}

public class ChangePasswordDto
{
    [Required(ErrorMessage = "Current password is required.")]
    public string CurrentPassword { get; set; } = string.Empty;

    [Required(ErrorMessage = "New password is required.")]
    [MinLength(8, ErrorMessage = "New password must be at least 8 characters.")]
    [MaxLength(128, ErrorMessage = "New password is too long.")]
    public string NewPassword { get; set; } = string.Empty;
}

public class DeleteAccountDto
{
    [Required(ErrorMessage = "Password is required to delete your account.")]
    public string Password { get; set; } = string.Empty;
}

[ApiController]
[Route("users")]
public class UsersController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly ImageService _imageService;
    private readonly IPasswordHasher<ApplicationUser> _passwordHasher;
    private readonly SessionRevocationService _revocationService;

    public UsersController(
        AppDbContext context,
        ImageService imageService,
        IPasswordHasher<ApplicationUser> passwordHasher,
        SessionRevocationService revocationService)
    {
        _context = context;
        _imageService = imageService;
        _passwordHasher = passwordHasher;
        _revocationService = revocationService;
    }

    [Authorize]
    [HttpGet("me")]
    public async Task<IActionResult> Me()
    {
        var id = User.FindFirstValue("sub");
        if (string.IsNullOrEmpty(id))
            return Unauthorized();

        var user = await _context.Users
            .AsNoTracking()
            .Where(u => u.Id == id)
            .Select(u => new CurrentUserDto
            {
                Id = u.Id,
                Email = u.Email,
                FirstName = u.FirstName,
                LastName = u.LastName,
                Avatar = u.Avatar,
                About = u.About,
                IsElderOwl = u.IsElderOwl
            })
            .FirstOrDefaultAsync();

        if (user == null)
            return Unauthorized();

        return Ok(user);
    }

    [Authorize]
    [EnableRateLimiting("upload")]
    [HttpPut("me")]
    public async Task<IActionResult> UpdateMe([FromForm] UpdateProfileDto dto)
    {
        var id = User.FindFirstValue("sub");
        if (string.IsNullOrEmpty(id))
            return Unauthorized();

        var firstName = dto.FirstName.Trim();
        var lastName = dto.LastName.Trim();
        var about = dto.About?.Trim();

        if (string.IsNullOrEmpty(firstName) || string.IsNullOrEmpty(lastName))
            return BadRequest(new { message = "First name and last name are required." });

        var user = await _context.Users.FirstOrDefaultAsync(u => u.Id == id);
        if (user == null)
            return Unauthorized();

        string? previousAvatar = null;
        string? newAvatar = null;
        if (dto.Avatar != null && dto.Avatar.Length > 0)
        {
            try
            {
                newAvatar = await _imageService.SaveImageAsync(dto.Avatar, "avatars");
                previousAvatar = user.Avatar;
                user.Avatar = newAvatar;
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        user.FirstName = firstName;
        user.LastName = lastName;
        user.About = string.IsNullOrEmpty(about) ? null : about;

        try
        {
            await _context.SaveChangesAsync();
        }
        catch
        {
            if (newAvatar != null)
            {
                try { _imageService.DeleteImage(newAvatar); } catch { }
            }
            throw;
        }

        if (!string.IsNullOrEmpty(previousAvatar) && previousAvatar.StartsWith("/uploads/", StringComparison.OrdinalIgnoreCase))
        {
            try { _imageService.DeleteImage(previousAvatar); } catch { }
        }

        return Ok(new CurrentUserDto
        {
            Id = user.Id,
            Email = user.Email,
            FirstName = user.FirstName,
            LastName = user.LastName,
            Avatar = user.Avatar,
            About = user.About,
            IsElderOwl = user.IsElderOwl
        });
    }

    [Authorize]
    [EnableRateLimiting("auth")]
    [HttpPut("me/password")]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordDto dto)
    {
        var id = User.FindFirstValue("sub");
        if (string.IsNullOrEmpty(id))
            return Unauthorized();

        var user = await _context.Users.FirstOrDefaultAsync(u => u.Id == id);
        if (user == null)
            return Unauthorized();

        var verification = _passwordHasher.VerifyHashedPassword(user, user.PasswordHash, dto.CurrentPassword);
        if (verification == PasswordVerificationResult.Failed)
            return BadRequest(new { message = "Current password is incorrect." });

        user.PasswordHash = _passwordHasher.HashPassword(user, dto.NewPassword);
        await _context.SaveChangesAsync();

        return NoContent();
    }

    [Authorize]
    [EnableRateLimiting("auth")]
    [HttpPost("me/delete")]
    public async Task<IActionResult> DeleteAccount([FromBody] DeleteAccountDto dto)
    {
        var id = User.FindFirstValue("sub");
        if (string.IsNullOrEmpty(id))
            return Unauthorized();

        var user = await _context.Users.FirstOrDefaultAsync(u => u.Id == id);
        if (user == null)
            return Unauthorized();

        var verification = _passwordHasher.VerifyHashedPassword(user, user.PasswordHash, dto.Password);
        if (verification == PasswordVerificationResult.Failed)
            return BadRequest(new { message = "Incorrect password." });

        var previousAvatar = user.Avatar;

        await _context.Posts
            .Where(p => p.AuthorId == id && !p.IsDeleted)
            .ExecuteUpdateAsync(s => s
                .SetProperty(p => p.IsDeleted, true)
                .SetProperty(p => p.UpdatedAt, DateTime.UtcNow));

        await _context.Comments
            .Where(c => c.AuthorId == id && !c.IsDeleted)
            .ExecuteUpdateAsync(s => s
                .SetProperty(c => c.IsDeleted, true)
                .SetProperty(c => c.UpdatedAt, DateTime.UtcNow));

        user.FirstName = "Deleted";
        user.LastName = "User";
        user.Email = null;
        user.About = null;
        user.Avatar = "/anonymous.png";
        user.PasswordHash = string.Empty;
        user.IsElderOwl = false;

        await _context.SaveChangesAsync();

        if (!string.IsNullOrEmpty(previousAvatar) && previousAvatar.StartsWith("/uploads/", StringComparison.OrdinalIgnoreCase))
        {
            try { _imageService.DeleteImage(previousAvatar); } catch { }
        }

        var jti = User.FindFirstValue("jti");
        if (!string.IsNullOrEmpty(jti))
        {
            _revocationService.Revoke(jti, DateTime.UtcNow.AddDays(15));
        }

        await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        return NoContent();
    }

    [Authorize]
    [HttpPut("{id}/follow")]
    public async Task<IActionResult> ToggleFollow(string id)
    {
        var currentUserId = User.FindFirstValue("sub");
        if (string.IsNullOrEmpty(currentUserId))
            return Unauthorized();

        if (currentUserId == id)
            return BadRequest(new { message = "You cannot follow yourself." });

        var target = await _context.Users
            .Include(u => u.Followers.Where(f => f.Id == currentUserId))
            .FirstOrDefaultAsync(u => u.Id == id);

        if (target == null)
            return NotFound(new { message = "User not found." });

        var existingFollower = target.Followers.FirstOrDefault();
        bool isFollowing;
        if (existingFollower != null)
        {
            target.Followers.Remove(existingFollower);
            isFollowing = false;
        }
        else
        {
            var me = await _context.Users.FindAsync(currentUserId);
            if (me == null) return Unauthorized();
            target.Followers.Add(me);
            isFollowing = true;
        }

        await _context.SaveChangesAsync();

        var followersCount = await _context.Users
            .AsNoTracking()
            .Where(u => u.Id == id)
            .Select(u => u.Followers.Count)
            .FirstAsync();

        return Ok(new { isFollowing, followersCount });
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetUser(string id)
    {
        if (string.IsNullOrWhiteSpace(id))
            return BadRequest(new { message = "Id must be provided." });

        var currentUserId = User.FindFirstValue("sub");

        var user = await _context.Users
            .AsNoTracking()
            .Where(u => u.Id == id)
            .Select(u => new UserDto
            {
                Id = u.Id,
                FirstName = u.FirstName,
                LastName = u.LastName,
                Avatar = u.Avatar,
                About = u.About,
                FollowersCount = u.Followers.Count,
                FollowingCount = u.Following.Count,
                IsFollowing = currentUserId != null && u.Followers.Any(f => f.Id == currentUserId)
            })
            .FirstOrDefaultAsync();

        if (user == null)
            return NotFound();

        return Ok(user);
    }

    [HttpGet]
    public async Task<IActionResult> GetUsers(
        [FromQuery] string? name,
        [FromQuery] int page = 0,
        [FromQuery] int size = 10)
    {
        page = Math.Max(0, page);
        size = Math.Clamp(size, 1, 50);

        var query = _context.Users.AsNoTracking();

        if (!string.IsNullOrWhiteSpace(name))
        {
            var term = name.Trim();
            if (term.Length > 100) term = term[..100];
            var escaped = term.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");
            query = query.Where(u =>
                (u.FirstName != null && EF.Functions.ILike(u.FirstName, $"%{escaped}%", "\\")) ||
                (u.LastName != null && EF.Functions.ILike(u.LastName, $"%{escaped}%", "\\")));
        }

        var users = await query
            .OrderBy(u => u.FirstName)
            .ThenBy(u => u.LastName)
            .ThenBy(u => u.Id)
            .Skip(page * size)
            .Take(size)
            .Select(u => new UserDto
            {
                Id = u.Id,
                FirstName = u.FirstName,
                LastName = u.LastName,
                Avatar = u.Avatar,
                About = u.About,
                FollowersCount = u.Followers.Count,
                FollowingCount = u.Following.Count
            })
            .ToListAsync();

        return Ok(users);
    }

    [HttpGet("{id}/posts")]
    public async Task<IActionResult> GetUserPosts(
        string id,
        [FromQuery] int page = 0,
        [FromQuery] int size = 20)
    {
        var currentUserId = User.FindFirstValue("sub");
        page = Math.Max(0, page);
        size = Math.Clamp(size, 1, 50);

        var posts = await _context.Posts
            .AsNoTracking()
            .Where(p => p.AuthorId == id)
            .OrderByDescending(p => p.CreatedAt)
            .ThenByDescending(p => p.Id)
            .Skip(page * size)
            .Take(size)
            .Select(p => new PostDto
            {
                Id = p.Id,
                Title = p.Title,
                Text = p.Text,
                Type = p.Type.ToString(),
                CreatedAt = p.CreatedAt,
                LikesCount = p.Likes.Count,
                CommentsCount = p.Comments.Count,
                IsLiked = currentUserId != null && p.Likes.Any(u => u.Id == currentUserId),
                IsSaved = currentUserId != null && p.SavedBy.Any(u => u.Id == currentUserId),
                Images = p.ImagePosts
                    .OrderBy(i => i.Position)
                    .Select(i => i.Url)
                    .ToList(),
                Author = new AuthorDto
                {
                    Id = p.Author.Id,
                    FullName = $"{p.Author.FirstName} {p.Author.LastName}".Trim(),
                    Avatar = p.Author.Avatar
                },
                Community = p.Community != null
                    ? new CommunitySummaryDto
                    {
                        Id = p.Community.Id,
                        Name = p.Community.Name,
                        Image = p.Community.Image
                    }
                    : null
            })
            .ToListAsync();

        return Ok(posts);
    }

    [HttpGet("{id}/communities")]
    public async Task<IActionResult> GetUserCommunities(
        string id,
        [FromQuery] int page = 0,
        [FromQuery] int size = 20)
    {
        page = Math.Max(0, page);
        size = Math.Clamp(size, 1, 50);

        var communities = await _context.Communities
            .AsNoTracking()
            .Where(c => c.Members.Any(m => m.Id == id))
            .OrderBy(c => c.Name)
            .ThenBy(c => c.Id)
            .Skip(page * size)
            .Take(size)
            .Select(c => new CommunitySummaryDto
            {
                Id = c.Id,
                Name = c.Name,
                Image = c.Image
            })
            .ToListAsync();

        return Ok(communities);
    }
}
