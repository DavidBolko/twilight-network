using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using server;
using server.Models;

[ApiController]
[Authorize]
[Route("friendship")]
public class FriendshipController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly IHubContext<NotificationHub> _hubContext;
    private readonly ChannelService _channelService;

    public FriendshipController(
        AppDbContext context,
        IHubContext<NotificationHub> hubContext,
        ChannelService channelService)
    {
        _context = context;
        _hubContext = hubContext;
        _channelService = channelService;
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetFriendship(string id)
    {
        var currentUserId = User.FindFirstValue("sub");
        if (currentUserId == null)
            return Unauthorized(new { message = "Not logged in." });

        var targetExists = await _context.Users.AsNoTracking().AnyAsync(u => u.Id == id);
        if (!targetExists)
            return NotFound(new { message = "User doesn't exist." });

        var exists = await _context.Friendships
            .AsNoTracking()
            .AnyAsync(f =>
                ((f.RequesterId == currentUserId && f.AddresseeId == id) ||
                 (f.RequesterId == id && f.AddresseeId == currentUserId)) &&
                f.Status == FriendshipStatus.Accepted);

        return Ok(exists);
    }

    [HttpGet("{id}/status")]
    public async Task<IActionResult> GetFriendshipStatus(string id)
    {
        var currentUserId = User.FindFirstValue("sub");
        if (currentUserId == null)
            return Unauthorized(new { message = "Not logged in." });

        var targetExists = await _context.Users.AsNoTracking().AnyAsync(u => u.Id == id);
        if (!targetExists)
            return NotFound(new { message = "User doesn't exist." });

        var friendship = await _context.Friendships
            .AsNoTracking()
            .FirstOrDefaultAsync(f =>
                (f.RequesterId == currentUserId && f.AddresseeId == id) ||
                (f.RequesterId == id && f.AddresseeId == currentUserId));

        if (friendship == null || friendship.Status == FriendshipStatus.Declined)
        {
            return Ok(new { status = "none", friendshipId = (long?)null, channelId = (long?)null });
        }

        string status = friendship.Status switch
        {
            FriendshipStatus.Accepted => "accepted",
            FriendshipStatus.Pending => friendship.RequesterId == currentUserId ? "pending_sent" : "pending_received",
            FriendshipStatus.Blocked => friendship.BlockedByUserId == currentUserId ? "blocked_by_me" : "blocked_by_other",
            _ => "none"
        };

        long? channelId = null;
        if (friendship.Status == FriendshipStatus.Accepted)
        {
            channelId = await _context.Channels
                .AsNoTracking()
                .Where(c =>
                    c.Type == ChannelType.DIRECT &&
                    c.Participants.Count == 2 &&
                    c.Participants.Any(p => p.UserId == currentUserId) &&
                    c.Participants.Any(p => p.UserId == id))
                .Select(c => (long?)c.Id)
                .FirstOrDefaultAsync();
        }

        return Ok(new { status, friendshipId = (long?)friendship.Id, channelId });
    }

    [HttpPost("{id}/block")]
    public async Task<IActionResult> BlockUser(string id)
    {
        var currentUserId = User.FindFirstValue("sub");
        if (currentUserId == null)
            return Unauthorized();

        if (currentUserId == id)
            return BadRequest(new { message = "Cannot block yourself." });

        var targetExists = await _context.Users.AsNoTracking().AnyAsync(u => u.Id == id);
        if (!targetExists)
            return NotFound(new { message = "User doesn't exist." });

        var existing = await _context.Friendships.FirstOrDefaultAsync(f =>
            (f.RequesterId == currentUserId && f.AddresseeId == id) ||
            (f.RequesterId == id && f.AddresseeId == currentUserId));

        if (existing != null)
        {
            existing.Status = FriendshipStatus.Blocked;
            existing.BlockedByUserId = currentUserId;
            existing.RespondedAt = DateTime.UtcNow;
        }
        else
        {
            _context.Friendships.Add(new Friendship
            {
                RequesterId = currentUserId,
                AddresseeId = id,
                Status = FriendshipStatus.Blocked,
                BlockedByUserId = currentUserId,
                RespondedAt = DateTime.UtcNow
            });
        }

        await _context.SaveChangesAsync();
        return Ok();
    }

    [HttpDelete("{id}/block")]
    public async Task<IActionResult> UnblockUser(string id)
    {
        var currentUserId = User.FindFirstValue("sub");
        if (currentUserId == null)
            return Unauthorized();

        var existing = await _context.Friendships.FirstOrDefaultAsync(f =>
            ((f.RequesterId == currentUserId && f.AddresseeId == id) ||
             (f.RequesterId == id && f.AddresseeId == currentUserId)) &&
            f.Status == FriendshipStatus.Blocked);

        if (existing == null)
            return NotFound(new { message = "Block not found." });

        if (existing.BlockedByUserId != currentUserId)
            return Forbid();

        _context.Friendships.Remove(existing);
        await _context.SaveChangesAsync();
        return NoContent();
    }

    [HttpPost("{id}")]
    public async Task<IActionResult> SendRequest(string id)
    {
        var currentUserId = User.FindFirstValue("sub");
        if (currentUserId == null)
            return Unauthorized(new { message = "Not logged in." });

        if (currentUserId == id)
            return BadRequest(new { message = "Cannot add yourself." });

        var users = await _context.Users
            .AsNoTracking()
            .Where(u => u.Id == currentUserId || u.Id == id)
            .Select(u => new { u.Id, u.FirstName, u.LastName, u.Avatar })
            .ToListAsync();

        var user = users.FirstOrDefault(u => u.Id == currentUserId);
        if (user == null)
            return Unauthorized(new { message = "User not found." });

        var receiver = users.FirstOrDefault(u => u.Id == id);
        if (receiver == null)
            return NotFound(new { message = "User doesn't exist." });

        var existing = await _context.Friendships.FirstOrDefaultAsync(f =>
            (f.RequesterId == currentUserId && f.AddresseeId == id) ||
            (f.RequesterId == id && f.AddresseeId == currentUserId));

        Friendship friendship;
        if (existing != null)
        {
            if (existing.Status == FriendshipStatus.Blocked)
                return StatusCode(StatusCodes.Status403Forbidden, new { message = "Cannot send friend request to this user." });

            if (existing.Status != FriendshipStatus.Declined)
                return Conflict(new { message = "Friendship already exists or is pending." });

            if (existing.RespondedAt.HasValue &&
                DateTime.UtcNow - existing.RespondedAt.Value < TimeSpan.FromHours(24))
            {
                return StatusCode(StatusCodes.Status429TooManyRequests,
                    new { message = "Please wait before sending another friend request." });
            }

            existing.RequesterId = currentUserId;
            existing.AddresseeId = receiver.Id;
            existing.Status = FriendshipStatus.Pending;
            existing.RespondedAt = null;
            existing.CreatedAt = DateTime.UtcNow;
            friendship = existing;
        }
        else
        {
            friendship = new Friendship
            {
                AddresseeId = receiver.Id,
                RequesterId = currentUserId,
                Status = FriendshipStatus.Pending
            };
            _context.Friendships.Add(friendship);
        }

        try
        {
            await _context.SaveChangesAsync();
        }
        catch (DbUpdateException)
        {
            return Conflict(new { message = "Friendship request already exists." });
        }

        var hasUnreadRequest = await _context.Notifications
            .AsNoTracking()
            .AnyAsync(n =>
                n.UserId == receiver.Id &&
                n.ActorId == currentUserId &&
                n.ResourceId == friendship.Id.ToString() &&
                n.Type == NotificationType.FriendRequest &&
                !n.IsRead);

        if (!hasUnreadRequest)
        {
            var notification = new Notification
            {
                UserId = receiver.Id,
                ActorId = currentUserId,
                ResourceId = friendship.Id.ToString(),
                Type = NotificationType.FriendRequest
            };

            _context.Notifications.Add(notification);
            await _context.SaveChangesAsync();

            var notificationDto = new NotificationDto
            {
                Id = notification.Id,
                Type = notification.Type.ToString(),
                IsRead = notification.IsRead,
                CreatedAt = notification.CreatedAt,
                ResourceId = notification.ResourceId,
                Actor = new AuthorDto
                {
                    Id = user.Id,
                    FullName = $"{user.FirstName} {user.LastName}".Trim(),
                    Avatar = user.Avatar
                }
            };

            await _hubContext.Clients
                .User(receiver.Id)
                .SendAsync("NewNotification", notificationDto);
        }

        return Ok();
    }

    [HttpDelete("{id}")]
    public async Task<IActionResult> RemoveFriend(string id)
    {
        var currentUserId = User.FindFirstValue("sub");
        if (currentUserId == null)
            return Unauthorized();

        var friendship = await _context.Friendships.FirstOrDefaultAsync(f =>
            (f.RequesterId == currentUserId && f.AddresseeId == id) ||
            (f.RequesterId == id && f.AddresseeId == currentUserId));

        if (friendship == null)
            return NotFound(new { message = "Friendship not found." });

        var canDelete =
            friendship.Status == FriendshipStatus.Accepted ||
            (friendship.Status == FriendshipStatus.Pending && friendship.RequesterId == currentUserId) ||
            (friendship.Status == FriendshipStatus.Blocked && friendship.BlockedByUserId == currentUserId);

        if (!canDelete)
            return Forbid();

        _context.Friendships.Remove(friendship);
        await _context.SaveChangesAsync();

        return NoContent();
    }

    [HttpPatch("{id:long}/accept")]
    public async Task<IActionResult> AcceptRequest(long id)
    {
        var currentUserId = User.FindFirstValue("sub");
        if (currentUserId == null)
            return Unauthorized();

        var friendship = await _context.Friendships.FindAsync(id);
        if (friendship == null)
            return NotFound();

        if (friendship.AddresseeId != currentUserId)
            return Forbid();

        if (friendship.Status != FriendshipStatus.Pending)
            return BadRequest(new { message = "Request is not pending." });

        var now = DateTime.UtcNow;
        var updated = await _context.Friendships
            .Where(f => f.Id == id && f.AddresseeId == currentUserId && f.Status == FriendshipStatus.Pending)
            .ExecuteUpdateAsync(s => s
                .SetProperty(f => f.Status, FriendshipStatus.Accepted)
                .SetProperty(f => f.RespondedAt, now));

        if (updated == 0)
            return Conflict(new { message = "Request is no longer pending." });

        var notification = new Notification
        {
            UserId = friendship.RequesterId,
            ActorId = currentUserId,
            ResourceId = friendship.Id.ToString(),
            Type = NotificationType.FriendAccepted
        };

        _context.Notifications.Add(notification);
        await _channelService.CreateDirectChannelAsync(currentUserId, friendship.RequesterId, saveChanges: false);
        await _context.SaveChangesAsync();

        var currentUser = await _context.Users
            .AsNoTracking()
            .Where(u => u.Id == currentUserId)
            .Select(u => new AuthorDto
            {
                Id = u.Id,
                FullName = $"{u.FirstName} {u.LastName}".Trim(),
                Avatar = u.Avatar
            })
            .FirstOrDefaultAsync();

        var notificationDto = new NotificationDto
        {
            Id = notification.Id,
            Type = notification.Type.ToString(),
            IsRead = notification.IsRead,
            CreatedAt = notification.CreatedAt,
            ResourceId = notification.ResourceId,
            Actor = currentUser
        };

        await _hubContext.Clients
            .User(friendship.RequesterId)
            .SendAsync("NewNotification", notificationDto);

        return Ok();
    }

    [HttpPatch("{id:long}/decline")]
    public async Task<IActionResult> DeclineRequest(long id)
    {
        var currentUserId = User.FindFirstValue("sub");
        if (currentUserId == null)
            return Unauthorized();

        var friendship = await _context.Friendships.FindAsync(id);
        if (friendship == null)
            return NotFound();

        if (friendship.AddresseeId != currentUserId)
            return Forbid();

        if (friendship.Status != FriendshipStatus.Pending)
            return BadRequest(new { message = "Request is not pending." });

        friendship.Status = FriendshipStatus.Declined;
        friendship.RespondedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();
        return Ok();
    }
}
