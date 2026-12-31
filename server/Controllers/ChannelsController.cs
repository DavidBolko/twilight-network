using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using server;

[ApiController]
[Authorize]
[Route("channels")]
public class ChannelsController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly IHubContext<ChatHub> _hubContext;

    public ChannelsController(AppDbContext context, IHubContext<ChatHub> hubContext)
    {
        _context = context;
        _hubContext = hubContext;
    }

    [HttpGet]
    public async Task<IActionResult> GetChannels([FromQuery] int page = 0, [FromQuery] int size = 50)
    {
        var currentUserId = User.FindFirstValue("sub");
        if (currentUserId == null) return Unauthorized();

        page = Math.Max(0, page);
        size = Math.Clamp(size, 1, 50);

        var channels = await _context.Channels
            .AsNoTracking()
            .Where(c => c.Participants.Any(p => p.UserId == currentUserId))
            .OrderByDescending(c => c.LastMessageAt ?? c.CreatedAt)
            .ThenByDescending(c => c.Id)
            .Skip(page * size)
            .Take(size)
            .Select(c => new
            {
                c.Id,
                c.Type,
                c.Title,
                c.LastMessageAt,
                LastMessage = c.Messages
                    .Where(m => m.DeletedAt == null)
                    .OrderByDescending(m => m.Id)
                    .Select(m => new
                    {
                        m.Id,
                        m.Text,
                        m.SenderId,
                        m.CreatedAt,
                    })
                    .FirstOrDefault(),
                UnreadCount = c.Messages.Count(m =>
                    m.DeletedAt == null &&
                    m.SenderId != currentUserId &&
                    !c.Participants.Any(p =>
                        p.UserId == currentUserId &&
                        p.LastReadMessageId != null &&
                        m.Id <= p.LastReadMessageId)),
                Participants = c.Participants.Select(p => new
                {
                    p.UserId,
                    p.User.FirstName,
                    p.User.LastName,
                    p.User.Avatar,
                    p.LastReadMessageId,
                    p.LastReadAt,
                }).ToList()
            })
            .ToListAsync();

        return Ok(channels);
    }

    [HttpPost("{channelId:long}/read")]
    public async Task<IActionResult> MarkAsRead(long channelId)
    {
        var currentUserId = User.FindFirstValue("sub");
        if (currentUserId == null) return Unauthorized();

        var participant = await _context.ChannelParticipants
            .FirstOrDefaultAsync(p => p.ChannelId == channelId && p.UserId == currentUserId);

        if (participant == null) return Forbid();

        var latestId = await _context.Messages
            .AsNoTracking()
            .Where(m => m.ChannelId == channelId && m.DeletedAt == null)
            .OrderByDescending(m => m.Id)
            .Select(m => (long?)m.Id)
            .FirstOrDefaultAsync();

        if (latestId.HasValue && (participant.LastReadMessageId == null || latestId.Value > participant.LastReadMessageId.Value))
        {
            participant.LastReadMessageId = latestId.Value;
            participant.LastReadAt = DateTime.UtcNow;
            await _context.SaveChangesAsync();

            var otherUserIds = await _context.ChannelParticipants
                .AsNoTracking()
                .Where(p => p.ChannelId == channelId && p.UserId != currentUserId)
                .Select(p => p.UserId)
                .ToListAsync();

            if (otherUserIds.Count > 0)
            {
                await _hubContext.Clients.Users(otherUserIds).SendAsync("MessagesRead", new
                {
                    channelId,
                    userId = currentUserId,
                    lastReadMessageId = participant.LastReadMessageId,
                    lastReadAt = participant.LastReadAt,
                });
            }
        }

        return Ok(new
        {
            channelId,
            lastReadMessageId = participant.LastReadMessageId,
            lastReadAt = participant.LastReadAt,
        });
    }
}
