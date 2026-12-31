using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using server;

[ApiController]
[Authorize(Roles = "ElderOwl")]
[Route("admin")]
public class AdminController : ControllerBase
{
    private readonly AppDbContext _context;

    public AdminController(AppDbContext context)
    {
        _context = context;
    }

    [HttpGet("stats")]
    public async Task<IActionResult> GetStats()
    {
        var usersCount = await _context.Users.AsNoTracking().CountAsync();
        var elderOwlsCount = await _context.Users.AsNoTracking().CountAsync(u => u.IsElderOwl);
        var communitiesCount = await _context.Communities.AsNoTracking().CountAsync();
        var postsCount = await _context.Posts.AsNoTracking().CountAsync();
        var commentsCount = await _context.Comments.AsNoTracking().CountAsync();
        var messagesCount = await _context.Messages.AsNoTracking().CountAsync(m => m.DeletedAt == null);

        return Ok(new
        {
            usersCount,
            elderOwlsCount,
            communitiesCount,
            postsCount,
            commentsCount,
            messagesCount,
        });
    }

    [HttpGet("users")]
    public async Task<IActionResult> GetUsers(
        [FromQuery] string? q = null,
        [FromQuery] int page = 0,
        [FromQuery] int size = 20)
    {
        page = Math.Max(0, page);
        size = Math.Clamp(size, 1, 50);

        var query = _context.Users.AsNoTracking();

        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim();
            if (term.Length > 100) term = term[..100];
            var escaped = term.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");
            query = query.Where(u =>
                (u.FirstName != null && EF.Functions.ILike(u.FirstName, $"%{escaped}%", "\\")) ||
                (u.LastName != null && EF.Functions.ILike(u.LastName, $"%{escaped}%", "\\")));
        }

        var users = await query
            .OrderByDescending(u => u.CreatedAt)
            .ThenBy(u => u.Id)
            .Skip(page * size)
            .Take(size)
            .Select(u => new
            {
                u.Id,
                u.FirstName,
                u.LastName,
                u.Avatar,
                u.IsElderOwl,
                u.CreatedAt,
                PostsCount = u.Posts.Count,
                CommunitiesCount = u.Communities.Count,
            })
            .ToListAsync();

        return Ok(users);
    }

    [HttpPut("users/{id}/elder-owl")]
    public async Task<IActionResult> ToggleElderOwl(string id)
    {
        var currentUserId = User.FindFirst("sub")?.Value;
        if (currentUserId == id)
            return BadRequest(new { message = "You cannot revoke your own ElderOwl role." });

        var user = await _context.Users.FirstOrDefaultAsync(u => u.Id == id);
        if (user == null)
            return NotFound(new { message = "User not found." });

        user.IsElderOwl = !user.IsElderOwl;
        await _context.SaveChangesAsync();

        return Ok(new { isElderOwl = user.IsElderOwl });
    }

    [HttpGet("communities")]
    public async Task<IActionResult> GetCommunities(
        [FromQuery] string? q = null,
        [FromQuery] int page = 0,
        [FromQuery] int size = 20)
    {
        page = Math.Max(0, page);
        size = Math.Clamp(size, 1, 50);

        var query = _context.Communities.AsNoTracking();

        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim();
            if (term.Length > 100) term = term[..100];
            var escaped = term.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");
            query = query.Where(c => EF.Functions.ILike(c.Name, $"%{escaped}%", "\\"));
        }

        var communities = await query
            .OrderByDescending(c => c.Members.Count)
            .ThenBy(c => c.Name)
            .ThenBy(c => c.Id)
            .Skip(page * size)
            .Take(size)
            .Select(c => new
            {
                c.Id,
                c.Name,
                c.Description,
                c.Image,
                CategoryName = c.Category != null ? c.Category.Name : null,
                MembersCount = c.Members.Count,
                PostsCount = c.Posts.Count,
                CreatorName = (c.Creator.FirstName + " " + c.Creator.LastName).Trim(),
            })
            .ToListAsync();

        return Ok(communities);
    }
}
