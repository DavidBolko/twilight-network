using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using server;

[ApiController]
[Authorize]
[Route("notifications")]
public class NotificationsController : ControllerBase
{
    private readonly AppDbContext _context;

    public NotificationsController(AppDbContext context) => _context = context;

    [HttpGet]
    public async Task<IActionResult> GetNotifications([FromQuery] int page = 0, [FromQuery] int size = 50)
    {
        var currentUserId = User.FindFirstValue("sub");
        if (currentUserId == null) return Unauthorized();

        page = Math.Max(0, page);
        size = Math.Clamp(size, 1, 50);

        var notifications = await _context.Notifications
            .AsNoTracking()
            .Where(n => n.UserId == currentUserId)
            .OrderByDescending(n => n.CreatedAt)
            .ThenByDescending(n => n.Id)
            .Skip(page * size)
            .Take(size)
            .Select(n => new NotificationDto
            {
                Id = n.Id,
                Type = n.Type.ToString(),
                IsRead = n.IsRead,
                CreatedAt = n.CreatedAt,
                ResourceId = n.ResourceId,
                Actor = n.Actor == null ? null : new AuthorDto
                {
                    Id = n.Actor.Id,
                    FullName = $"{n.Actor.FirstName} {n.Actor.LastName}".Trim(),
                    Avatar = n.Actor.Avatar
                }
            })
            .ToListAsync();

        return Ok(notifications);
    }

    [HttpPatch("read-all")]
    public async Task<IActionResult> MarkAllAsRead()
    {
        var currentUserId = User.FindFirstValue("sub");
        if (currentUserId == null) return Unauthorized();

        await _context.Notifications
            .Where(n => n.UserId == currentUserId && !n.IsRead)
            .ExecuteUpdateAsync(n => n.SetProperty(x => x.IsRead, true));

        return Ok();
    }
}
