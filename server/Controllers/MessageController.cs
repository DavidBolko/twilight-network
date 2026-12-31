using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using server;
using server.Models;

[ApiController]
[Authorize]
[Route("channels/{channelId:long}/messages")]
public class MessagesController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly IHubContext<ChatHub> _hubContext;

    public MessagesController(AppDbContext context, IHubContext<ChatHub> hubContext)
    {
        _context = context;
        _hubContext = hubContext;
    }

    [HttpGet]
    public async Task<IActionResult> GetMessages(
        long channelId,
        [FromQuery] int page = 0,
        [FromQuery] int size = 50,
        [FromQuery] long? beforeId = null)
    {
        var currentUserId = User.FindFirstValue("sub");
        if (currentUserId == null) return Unauthorized();

        page = Math.Max(0, page);
        size = Math.Clamp(size, 1, 50);

        var isMember = await _context.ChannelParticipants
            .AsNoTracking()
            .AnyAsync(p => p.ChannelId == channelId && p.UserId == currentUserId);
        if (!isMember) return Forbid();

        IQueryable<Message> query = _context.Messages
            .AsNoTracking()
            .Where(m => m.ChannelId == channelId && m.DeletedAt == null);

        if (beforeId.HasValue)
        {
            query = query
                .Where(m => m.Id < beforeId.Value)
                .OrderByDescending(m => m.Id)
                .Take(size);
        }
        else
        {
            query = query
                .OrderByDescending(m => m.Id)
                .Skip(page * size)
                .Take(size);
        }

        var messages = await query
            .Select(m => new MessageDto
            {
                Id = m.Id,
                ChannelId = m.ChannelId,
                Text = m.Text ?? string.Empty,
                Type = m.Type,
                CreatedAt = m.CreatedAt,
                SenderId = m.SenderId,
                SenderFirstName = m.Sender.FirstName,
                SenderLastName = m.Sender.LastName,
                SenderAvatar = m.Sender.Avatar,
            })
            .ToListAsync();

        messages.Reverse();
        return Ok(messages);
    }

    [HttpPost]
    public async Task<IActionResult> SendMessage(long channelId, [FromBody] SendMessageDto dto)
    {
        var currentUserId = User.FindFirstValue("sub");
        if (currentUserId == null) return Unauthorized();

        var text = dto.Text.Trim();
        if (string.IsNullOrEmpty(text))
            return BadRequest(new { message = "Message cannot be empty." });

        var participant = await _context.ChannelParticipants
            .Where(p => p.ChannelId == channelId && p.UserId == currentUserId)
            .Select(p => new
            {
                p.Channel,
                p.User.FirstName,
                p.User.LastName,
                p.User.Avatar
            })
            .FirstOrDefaultAsync();

        if (participant == null) return Forbid();

        if (participant.Channel.Type == ChannelType.DIRECT)
        {
            var otherUserId = await _context.ChannelParticipants
                .AsNoTracking()
                .Where(p => p.ChannelId == channelId && p.UserId != currentUserId)
                .Select(p => p.UserId)
                .FirstOrDefaultAsync();

            if (otherUserId != null)
            {
                var isFriend = await _context.Friendships
                    .AsNoTracking()
                    .AnyAsync(f =>
                        ((f.RequesterId == currentUserId && f.AddresseeId == otherUserId) ||
                         (f.RequesterId == otherUserId && f.AddresseeId == currentUserId)) &&
                        f.Status == FriendshipStatus.Accepted);

                if (!isFriend)
                    return Forbid();
            }
        }

        var message = new Message
        {
            ChannelId = channelId,
            SenderId = currentUserId,
            Text = text,
            Type = MessageType.TEXT,
            CreatedAt = DateTime.UtcNow
        };

        _context.Messages.Add(message);
        participant.Channel.LastMessageAt = message.CreatedAt;

        await _context.SaveChangesAsync();

        await _context.ChannelParticipants
            .Where(p => p.ChannelId == channelId && p.UserId == currentUserId)
            .ExecuteUpdateAsync(s => s
                .SetProperty(p => p.LastReadMessageId, message.Id)
                .SetProperty(p => p.LastReadAt, message.CreatedAt));

        var messageDto = new MessageDto
        {
            Id = message.Id,
            ChannelId = message.ChannelId,
            Text = message.Text,
            Type = message.Type,
            CreatedAt = message.CreatedAt,
            SenderId = currentUserId,
            SenderFirstName = participant.FirstName,
            SenderLastName = participant.LastName,
            SenderAvatar = participant.Avatar
        };

        var participantUserIds = await _context.ChannelParticipants
            .AsNoTracking()
            .Where(p => p.ChannelId == channelId)
            .Select(p => p.UserId)
            .ToListAsync();

        if (participantUserIds.Count > 0)
        {
            await _hubContext.Clients.Users(participantUserIds).SendAsync("NewMessage", messageDto);
        }

        return Ok(messageDto);
    }
}
