using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using server;

[Authorize]
public class ChatHub : Hub
{
    private readonly AppDbContext _context;

    public ChatHub(AppDbContext context)
    {
        _context = context;
    }

    public async Task JoinChannel(string channelId)
    {
        var userId = Context.User?.FindFirstValue("sub");
        if (string.IsNullOrEmpty(userId))
            throw new HubException("Unauthorized.");

        if (!long.TryParse(channelId, out var id))
            throw new HubException("Invalid channel ID.");

        var isMember = await _context.ChannelParticipants
            .AsNoTracking()
            .AnyAsync(p => p.ChannelId == id && p.UserId == userId);

        if (!isMember)
            throw new HubException("Forbidden.");

        await Groups.AddToGroupAsync(Context.ConnectionId, id.ToString());
    }

    public async Task LeaveChannel(string channelId)
    {
        if (!long.TryParse(channelId, out var id))
            throw new HubException("Invalid channel ID.");

        await Groups.RemoveFromGroupAsync(Context.ConnectionId, id.ToString());
    }

    public async Task Typing(long channelId, bool isTyping)
    {
        var userId = Context.User?.FindFirstValue("sub");
        if (string.IsNullOrEmpty(userId))
            throw new HubException("Unauthorized.");

        var isMember = await _context.ChannelParticipants
            .AsNoTracking()
            .AnyAsync(p => p.ChannelId == channelId && p.UserId == userId);

        if (!isMember)
            throw new HubException("Forbidden.");

        var otherUserIds = await _context.ChannelParticipants
            .AsNoTracking()
            .Where(p => p.ChannelId == channelId && p.UserId != userId)
            .Select(p => p.UserId)
            .ToListAsync();

        if (otherUserIds.Count > 0)
        {
            await Clients.Users(otherUserIds).SendAsync("UserTyping", new
            {
                channelId,
                userId,
                isTyping,
            });
        }
    }
}
