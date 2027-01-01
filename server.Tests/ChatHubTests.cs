using System.Security.Claims;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.SignalR;
using server.Models;

namespace server.Tests;

public class ChatHubTests
{
    [Fact]
    public async Task JoinChannel_ValidatesAuthChannelIdAndMembership()
    {
        var (db, conn) = TestDbFactory.Create();
        await using var _ = db;
        await using var __ = conn;

        var member = TestDbFactory.SeedUser(db, "m@test.local", "Member", "Owl");
        var outsider = TestDbFactory.SeedUser(db, "o@test.local", "Outsider", "Owl");
        var channel = new Channel { Type = ChannelType.DIRECT };
        db.Channels.Add(channel);
        await db.SaveChangesAsync();
        db.ChannelParticipants.Add(new ChannelParticipant { ChannelId = channel.Id, UserId = member.Id });
        await db.SaveChangesAsync();

        var groups = new RecordingGroupManager();
        var clients = new FakeHubCallerClients();
        var hub = new ChatHub(db) { Groups = groups, Clients = clients };

        // Missing sub
        hub.Context = new FakeHubCallerContext("conn-1", new ClaimsPrincipal(new ClaimsIdentity()));
        var unauthEx = await Assert.ThrowsAsync<HubException>(() => hub.JoinChannel(channel.Id.ToString()));
        Assert.Equal("Unauthorized.", unauthEx.Message);

        // Invalid channel ID
        hub.Context = new FakeHubCallerContext("conn-1", MakeUser(member.Id));
        var invalidEx = await Assert.ThrowsAsync<HubException>(() => hub.JoinChannel("not-a-number"));
        Assert.Equal("Invalid channel ID.", invalidEx.Message);

        // Non-member
        hub.Context = new FakeHubCallerContext("conn-2", MakeUser(outsider.Id));
        var forbidEx = await Assert.ThrowsAsync<HubException>(() => hub.JoinChannel(channel.Id.ToString()));
        Assert.Equal("Forbidden.", forbidEx.Message);

        // Valid member
        hub.Context = new FakeHubCallerContext("conn-1", MakeUser(member.Id));
        await hub.JoinChannel(channel.Id.ToString());
        Assert.Single(groups.Added);
        Assert.Equal(("conn-1", channel.Id.ToString()), groups.Added[0]);
    }

    [Fact]
    public async Task LeaveChannel_ValidatesIdAndRemovesFromGroup()
    {
        var (db, conn) = TestDbFactory.Create();
        await using var _ = db;
        await using var __ = conn;

        var groups = new RecordingGroupManager();
        var hub = new ChatHub(db)
        {
            Groups = groups,
            Clients = new FakeHubCallerClients(),
            Context = new FakeHubCallerContext("conn-7", MakeUser("u-1")),
        };

        var invalidEx = await Assert.ThrowsAsync<HubException>(() => hub.LeaveChannel("abc"));
        Assert.Equal("Invalid channel ID.", invalidEx.Message);

        await hub.LeaveChannel("42");
        Assert.Single(groups.Removed);
        Assert.Equal(("conn-7", "42"), groups.Removed[0]);
    }

    [Fact]
    public async Task Typing_ValidatesAuthMembershipAndBroadcastsOnlyToOtherParticipants()
    {
        var (db, conn) = TestDbFactory.Create();
        await using var _ = db;
        await using var __ = conn;

        var u1 = TestDbFactory.SeedUser(db, "t1@test.local", "One", "Owl");
        var u2 = TestDbFactory.SeedUser(db, "t2@test.local", "Two", "Owl");
        var outsider = TestDbFactory.SeedUser(db, "t3@test.local", "Three", "Owl");

        var channel = new Channel { Type = ChannelType.DIRECT };
        db.Channels.Add(channel);
        await db.SaveChangesAsync();
        db.ChannelParticipants.AddRange(
            new ChannelParticipant { ChannelId = channel.Id, UserId = u1.Id },
            new ChannelParticipant { ChannelId = channel.Id, UserId = u2.Id });
        await db.SaveChangesAsync();

        var clients = new FakeHubCallerClients();
        var hub = new ChatHub(db)
        {
            Groups = new RecordingGroupManager(),
            Clients = clients,
        };

        // Missing sub
        hub.Context = new FakeHubCallerContext("conn-1", new ClaimsPrincipal(new ClaimsIdentity()));
        await Assert.ThrowsAsync<HubException>(() => hub.Typing(channel.Id, true));

        // Non-member
        hub.Context = new FakeHubCallerContext("conn-3", MakeUser(outsider.Id));
        var forbidEx = await Assert.ThrowsAsync<HubException>(() => hub.Typing(channel.Id, true));
        Assert.Equal("Forbidden.", forbidEx.Message);

        // Valid member broadcasts only to u2
        hub.Context = new FakeHubCallerContext("conn-1", MakeUser(u1.Id));
        await hub.Typing(channel.Id, true);

        Assert.Single(clients.SentMessages);
        var (target, method, _) = clients.SentMessages[0];
        Assert.Equal("UserTyping", method);
        Assert.Equal($"users:{u2.Id}", target);
    }

    private static ClaimsPrincipal MakeUser(string userId) =>
        new(new ClaimsIdentity([new Claim("sub", userId)], "TestAuth"));

    private sealed class FakeHubCallerContext(string connectionId, ClaimsPrincipal user) : HubCallerContext
    {
        public override string ConnectionId => connectionId;
        public override string? UserIdentifier => user.FindFirstValue("sub");
        public override ClaimsPrincipal? User => user;
        public override IDictionary<object, object?> Items { get; } = new Dictionary<object, object?>();
        public override IFeatureCollection Features { get; } = new FeatureCollection();
        public override CancellationToken ConnectionAborted => CancellationToken.None;
        public override void Abort() { }
    }

    private sealed class RecordingGroupManager : IGroupManager
    {
        public List<(string ConnectionId, string GroupName)> Added { get; } = [];
        public List<(string ConnectionId, string GroupName)> Removed { get; } = [];

        public Task AddToGroupAsync(string connectionId, string groupName, CancellationToken cancellationToken = default)
        {
            Added.Add((connectionId, groupName));
            return Task.CompletedTask;
        }

        public Task RemoveFromGroupAsync(string connectionId, string groupName, CancellationToken cancellationToken = default)
        {
            Removed.Add((connectionId, groupName));
            return Task.CompletedTask;
        }
    }

    private sealed class FakeHubCallerClients : IHubCallerClients
    {
        public List<(string Target, string Method, object?[] Args)> SentMessages { get; } = [];
        private IClientProxy Proxy(string target) => new RecordingProxy(target, SentMessages);

        public IClientProxy All => Proxy("all");
        public IClientProxy AllExcept(IReadOnlyList<string> excludedConnectionIds) => Proxy("all-except");
        public IClientProxy Caller => Proxy("caller");
        public IClientProxy Client(string connectionId) => Proxy($"client:{connectionId}");
        public IClientProxy Clients(IReadOnlyList<string> connectionIds) => Proxy("clients");
        public IClientProxy Group(string groupName) => Proxy($"group:{groupName}");
        public IClientProxy GroupExcept(string groupName, IReadOnlyList<string> excludedConnectionIds) => Proxy($"group-except:{groupName}");
        public IClientProxy Groups(IReadOnlyList<string> groupNames) => Proxy("groups");
        public IClientProxy Others => Proxy("others");
        public IClientProxy OthersInGroup(string groupName) => Proxy($"others-in-group:{groupName}");
        public IClientProxy User(string userId) => Proxy($"user:{userId}");
        public IClientProxy Users(IReadOnlyList<string> userIds) => Proxy($"users:{string.Join(',', userIds)}");
    }

    private sealed class RecordingProxy(string target, List<(string Target, string Method, object?[] Args)> log) : IClientProxy
    {
        public Task SendCoreAsync(string method, object?[] args, CancellationToken cancellationToken = default)
        {
            log.Add((target, method, args));
            return Task.CompletedTask;
        }
    }
}
