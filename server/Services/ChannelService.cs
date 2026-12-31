using System.Collections.Concurrent;
using Microsoft.EntityFrameworkCore;
using server;

public class ChannelService
{
    private static readonly ConcurrentDictionary<string, SemaphoreSlim> PairLocks = new();
    private readonly AppDbContext _context;

    public ChannelService(AppDbContext context) => _context = context;

    public async Task CreateDirectChannelAsync(string userId1, string userId2, bool saveChanges = true)
    {
        var pairKey = string.CompareOrdinal(userId1, userId2) <= 0
            ? $"{userId1}:{userId2}"
            : $"{userId2}:{userId1}";

        var pairLock = PairLocks.GetOrAdd(pairKey, _ => new SemaphoreSlim(1, 1));
        await pairLock.WaitAsync();
        try
        {
            var existingExists = await _context.Channels
                .AsNoTracking()
                .AnyAsync(c =>
                    c.Type == ChannelType.DIRECT &&
                    c.Participants.Count == 2 &&
                    c.Participants.Any(p => p.UserId == userId1) &&
                    c.Participants.Any(p => p.UserId == userId2));

            if (existingExists)
                return;

            var channel = new Channel
            {
                Type = ChannelType.DIRECT,
            };
            channel.Participants.Add(new ChannelParticipant { UserId = userId1 });
            channel.Participants.Add(new ChannelParticipant { UserId = userId2 });

            _context.Channels.Add(channel);

            if (saveChanges)
                await _context.SaveChangesAsync();
        }
        finally
        {
            pairLock.Release();
        }
    }
}
