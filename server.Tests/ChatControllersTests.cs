using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using server.Models;

namespace server.Tests;

public class ChatControllersTests
{
    [Fact]
    public async Task ChannelsController_GetChannelsAndMarkAsRead_TracksUnreadAndBroadcasts()
    {
        var (db, conn) = TestDbFactory.Create();
        await using var _ = db;
        await using var __ = conn;

        var u1 = TestDbFactory.SeedUser(db, "c1@test.local", "Alice", "Owl");
        var u2 = TestDbFactory.SeedUser(db, "c2@test.local", "Bob", "Owl");
        var outsider = TestDbFactory.SeedUser(db, "c3@test.local", "Oscar", "Owl");

        var channel = new Channel { Type = ChannelType.DIRECT, CreatedAt = DateTime.UtcNow.AddMinutes(-10) };
        db.Channels.Add(channel);
        await db.SaveChangesAsync();

        db.ChannelParticipants.AddRange(
            new ChannelParticipant { ChannelId = channel.Id, UserId = u1.Id },
            new ChannelParticipant { ChannelId = channel.Id, UserId = u2.Id });

        var m1 = new Message { ChannelId = channel.Id, SenderId = u2.Id, Text = "First", Type = MessageType.TEXT, CreatedAt = DateTime.UtcNow.AddMinutes(-5) };
        var m2 = new Message { ChannelId = channel.Id, SenderId = u2.Id, Text = "Second", Type = MessageType.TEXT, CreatedAt = DateTime.UtcNow.AddMinutes(-2) };
        db.Messages.AddRange(m1, m2);
        channel.LastMessageAt = m2.CreatedAt;
        await db.SaveChangesAsync();

        var hub = new FakeHubContext<ChatHub>();
        var controller = new ChannelsController(db, hub);

        // Outsider cannot mark channel read
        ControllerTestHelper.SetUser(controller, outsider.Id);
        Assert.IsType<ForbidResult>(await controller.MarkAsRead(channel.Id));

        // u1 sees 2 unread messages
        ControllerTestHelper.SetUser(controller, u1.Id);
        var beforeOk = Assert.IsType<OkObjectResult>(await controller.GetChannels());
        var beforeJson = System.Text.Json.JsonSerializer.Serialize(beforeOk.Value);
        Assert.Contains("\"UnreadCount\":2", beforeJson);

        // Mark as read updates LastReadMessageId and broadcasts MessagesRead to u2
        var readOk = Assert.IsType<OkObjectResult>(await controller.MarkAsRead(channel.Id));
        var readJson = System.Text.Json.JsonSerializer.Serialize(readOk.Value);
        Assert.Contains($"\"lastReadMessageId\":{m2.Id}", readJson);
        Assert.Single(hub.SentMessages);
        Assert.Equal("MessagesRead", hub.SentMessages[0].Method);

        var p1 = await db.ChannelParticipants.AsNoTracking()
            .SingleAsync(p => p.ChannelId == channel.Id && p.UserId == u1.Id);
        Assert.Equal(m2.Id, p1.LastReadMessageId);

        // Unread count is now 0
        var afterOk = Assert.IsType<OkObjectResult>(await controller.GetChannels());
        var afterJson = System.Text.Json.JsonSerializer.Serialize(afterOk.Value);
        Assert.Contains("\"UnreadCount\":0", afterJson);
    }

    [Fact]
    public async Task MessagesController_GetMessagesAndSendMessage_EnforcesRulesAndBroadcasts()
    {
        var (db, conn) = TestDbFactory.Create();
        await using var _ = db;
        await using var __ = conn;

        var u1 = TestDbFactory.SeedUser(db, "m1@test.local", "Alice", "Owl");
        var u2 = TestDbFactory.SeedUser(db, "m2@test.local", "Bob", "Owl");
        var outsider = TestDbFactory.SeedUser(db, "m3@test.local", "Oscar", "Owl");

        var channel = new Channel { Type = ChannelType.DIRECT, CreatedAt = DateTime.UtcNow.AddMinutes(-10) };
        db.Channels.Add(channel);
        await db.SaveChangesAsync();

        db.ChannelParticipants.AddRange(
            new ChannelParticipant { ChannelId = channel.Id, UserId = u1.Id },
            new ChannelParticipant { ChannelId = channel.Id, UserId = u2.Id });

        var m1 = new Message { ChannelId = channel.Id, SenderId = u1.Id, Text = "Msg 1", Type = MessageType.TEXT, CreatedAt = DateTime.UtcNow.AddMinutes(-5) };
        var m2 = new Message { ChannelId = channel.Id, SenderId = u2.Id, Text = "Msg 2", Type = MessageType.TEXT, CreatedAt = DateTime.UtcNow.AddMinutes(-4) };
        var m3 = new Message { ChannelId = channel.Id, SenderId = u1.Id, Text = "Msg 3", Type = MessageType.TEXT, CreatedAt = DateTime.UtcNow.AddMinutes(-3) };
        db.Messages.AddRange(m1, m2, m3);
        await db.SaveChangesAsync();

        var hub = new FakeHubContext<ChatHub>();
        var controller = new MessagesController(db, hub);

        // Non-member forbidden
        ControllerTestHelper.SetUser(controller, outsider.Id);
        Assert.IsType<ForbidResult>(await controller.GetMessages(channel.Id));
        Assert.IsType<ForbidResult>(await controller.SendMessage(channel.Id, new SendMessageDto { Text = "Hi" }));

        // Member pagination with beforeId returns older messages ascending
        ControllerTestHelper.SetUser(controller, u1.Id);
        var pagedOk = Assert.IsType<OkObjectResult>(await controller.GetMessages(channel.Id, beforeId: m3.Id, size: 10));
        var paged = Assert.IsType<List<MessageDto>>(pagedOk.Value);
        Assert.Equal(2, paged.Count);
        Assert.Equal(["Msg 1", "Msg 2"], paged.Select(m => m.Text).ToArray());

        // Blank message rejected
        Assert.IsType<BadRequestObjectResult>(await controller.SendMessage(channel.Id, new SendMessageDto { Text = "   " }));

        // DIRECT channel without Accepted friendship forbidden
        Assert.IsType<ForbidResult>(await controller.SendMessage(channel.Id, new SendMessageDto { Text = "Before friends" }));

        // Accepted friendship allows sending, updates LastMessageAt + LastReadMessageId, broadcasts NewMessage
        db.Friendships.Add(new Friendship
        {
            RequesterId = u1.Id,
            AddresseeId = u2.Id,
            Status = FriendshipStatus.Accepted,
        });
        await db.SaveChangesAsync();

        var sentOk = Assert.IsType<OkObjectResult>(await controller.SendMessage(channel.Id, new SendMessageDto { Text = "  Hello Bob!  " }));
        var sentDto = Assert.IsType<MessageDto>(sentOk.Value);
        Assert.Equal("Hello Bob!", sentDto.Text);
        Assert.Equal(u1.Id, sentDto.SenderId);
        Assert.Single(hub.SentMessages);
        Assert.Equal("NewMessage", hub.SentMessages[0].Method);

        db.ChangeTracker.Clear();
        var updatedChannel = await db.Channels.AsNoTracking().SingleAsync(c => c.Id == channel.Id);
        Assert.NotNull(updatedChannel.LastMessageAt);

        var senderParticipant = await db.ChannelParticipants.AsNoTracking()
            .SingleAsync(p => p.ChannelId == channel.Id && p.UserId == u1.Id);
        Assert.Equal(sentDto.Id, senderParticipant.LastReadMessageId);
    }
}
