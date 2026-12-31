using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using server.Models;

namespace server.Data;

public static class DbSeeder
{
    public const string DemoPassword = "Password123!";
    private const string SentinelAdminEmail = "admin@twilight.local";

    private static readonly string[] DefaultCategories =
    [
        "General",
        "Technology",
        "Programming",
        "Gaming",
        "Art & Design",
        "Music",
        "Science",
        "Movies & TV",
        "Books",
        "Photography"
    ];

    public static async Task SeedAsync(IServiceProvider services, bool includeDemoData)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var hasher = scope.ServiceProvider.GetRequiredService<IPasswordHasher<ApplicationUser>>();
        var logger = scope.ServiceProvider.GetRequiredService<ILoggerFactory>().CreateLogger("DbSeeder");

        var categories = await EnsureCategoriesAsync(db);

        if (!includeDemoData)
        {
            logger.LogInformation("Categories ensured ({Count} total). Skipping demo data.", categories.Count);
            return;
        }

        var alreadySeeded = await db.Users
            .AsNoTracking()
            .AnyAsync(u => u.Email != null && u.Email.ToLower() == SentinelAdminEmail);

        if (alreadySeeded)
        {
            await EnsureTestAccountAndChatFixturesAsync(db, hasher, logger);
            logger.LogInformation("Demo data already present. Ensured test account and chat fixtures.");
            return;
        }

        var now = DateTime.UtcNow;

        // Users
        var elena = CreateUser(hasher, "Elena", "Night", SentinelAdminEmail, "/twilight.png", "Founder and Elder Owl keeping Twilight calm after dark.", isElderOwl: true, now.AddDays(-90));
        var david = CreateUser(hasher, "David", "Kováč", "david@twilight.local", "/avatar.png", "Full-stack builder obsessed with fast UIs, OOCSS, and PostgreSQL.", isElderOwl: false, now.AddDays(-75));
        var maya = CreateUser(hasher, "Maya", "Chen", "maya@twilight.local", "/anonymous.png", "UI designer & night photographer. Loves moody neon and clean typography.", isElderOwl: false, now.AddDays(-60));
        var lucas = CreateUser(hasher, "Lucas", "Novak", "lucas@twilight.local", "/avatar.png", "Late-night RPG player, synthwave listener, and Linux tinkerer.", isElderOwl: false, now.AddDays(-45));
        var sofia = CreateUser(hasher, "Sofia", "Morales", "sofia@twilight.local", "/anonymous.png", "Astrophysics student sharing sky photos and book recs.", isElderOwl: false, now.AddDays(-30));

        db.Users.AddRange(elena, david, maya, lucas, sofia);

        // Communities
        var lounge = new Community
        {
            Id = Guid.NewGuid(),
            Name = "Twilight Lounge",
            Description = "General late-night conversations, introductions, and quiet thoughts.",
            Image = "/twilight.png",
            Creator = elena,
            Category = categories["General"],
            Members = [elena, david, maya, lucas, sofia],
            NightOwls = [david]
        };

        var code = new Community
        {
            Id = Guid.NewGuid(),
            Name = "Code & Systems",
            Description = ".NET, React, databases, performance, and clean architecture.",
            Image = "/avatar.png",
            Creator = david,
            Category = categories["Programming"],
            Members = [david, elena, maya, lucas],
            NightOwls = [elena]
        };

        var gaming = new Community
        {
            Id = Guid.NewGuid(),
            Name = "Midnight Gaming",
            Description = "Indie gems, co-op sessions, and late-night backlog runs.",
            Image = "/anonymous.png",
            Creator = lucas,
            Category = categories["Gaming"],
            Members = [lucas, david, sofia],
            NightOwls = [sofia]
        };

        var visual = new Community
        {
            Id = Guid.NewGuid(),
            Name = "Visual Craft",
            Description = "UI design systems, OOCSS experiments, photography, and digital art.",
            Image = "/twilight.png",
            Creator = maya,
            Category = categories["Art & Design"],
            Members = [maya, elena, sofia, david],
            NightOwls = [sofia]
        };

        db.Communities.AddRange(lounge, code, gaming, visual);

        // Posts spread across hours and days for hot/new/top + time filters
        var p1 = new Post
        {
            Id = Guid.NewGuid(),
            Title = "Welcome to Twilight Network",
            Text = "No ads, no bloated feeds, no endless tracking. Grab a warm drink, join a couple of communities, and make yourself at home.",
            Type = PostType.Text,
            Author = elena,
            Community = lounge,
            CreatedAt = now.AddDays(-14),
            Likes = [elena, david, maya, lucas, sofia],
            SavedBy = [david, maya]
        };

        var p2 = new Post
        {
            Id = Guid.NewGuid(),
            Title = "Why pure OOCSS feels so much cleaner than huge utility strings",
            Text = "Moved our layout primitives into tokens/base/objects/components layers with CSS nesting. Main stylesheet dropped under 5 KB gzipped and JSX became way easier to read.",
            Type = PostType.Text,
            Author = david,
            Community = code,
            CreatedAt = now.AddDays(-2),
            Likes = [david, elena, maya, lucas],
            SavedBy = [maya, elena]
        };

        var p3 = new Post
        {
            Id = Guid.NewGuid(),
            Title = "Late-night color palette notes",
            Text = "Pairing deep indigo (#0F0F1C) with soft violet (#A78BFA) keeps contrast gentle at 1 AM while still making interactive actions pop.",
            Type = PostType.Text,
            Author = maya,
            Community = visual,
            CreatedAt = now.AddHours(-18),
            Likes = [maya, elena, sofia],
            SavedBy = [elena, sofia]
        };

        var p4 = new Post
        {
            Id = Guid.NewGuid(),
            Title = "What indie game stole your weekend lately?",
            Text = "Looking for something atmospheric I can finish in 8-12 hours. Bonus points for great soundtrack.",
            Type = PostType.Text,
            Author = lucas,
            Community = gaming,
            CreatedAt = now.AddHours(-10),
            Likes = [lucas, david, sofia],
            SavedBy = [david]
        };

        var p5 = new Post
        {
            Id = Guid.NewGuid(),
            Title = "HttpOnly Cookie Auth + SignalR is criminally underrated",
            Text = "No tokens in sessionStorage, no access_token query strings in proxy logs, instant logout, and one clean reverse proxy path.",
            Type = PostType.Text,
            Author = elena,
            Community = code,
            CreatedAt = now.AddHours(-5),
            Likes = [elena, david, lucas],
            SavedBy = [david]
        };

        var p6 = new Post
        {
            Id = Guid.NewGuid(),
            Title = "Clear skies tonight for stargazing",
            Text = "If you are away from city lights, Jupiter and Orion are razor sharp after 22:00. Worth stepping out for five minutes.",
            Type = PostType.Text,
            Author = sofia,
            Community = lounge,
            CreatedAt = now.AddHours(-2),
            Likes = [sofia, maya, elena],
            SavedBy = [maya]
        };

        var p7 = new Post
        {
            Id = Guid.NewGuid(),
            Title = "Personal tip: preload routes on hover intent",
            Text = "Humans take ~150ms between hovering a link and clicking it. Starting the fetch on hover makes an SPA feel instant.",
            Type = PostType.Text,
            Author = david,
            Community = null,
            CreatedAt = now.AddMinutes(-45),
            Likes = [david, maya],
            SavedBy = [elena]
        };

        var p8 = new Post
        {
            Id = Guid.NewGuid(),
            Title = "Favorite album for deep focus?",
            Text = "Mine this week is pure ambient synth and light rain. Drop yours below.",
            Type = PostType.Text,
            Author = maya,
            Community = lounge,
            CreatedAt = now.AddDays(-5),
            Likes = [maya, lucas, david, sofia],
            SavedBy = [lucas]
        };

        var p9 = new Post
        {
            Id = Guid.NewGuid(),
            Title = "EF Core performance checklist",
            Text = "1) AsNoTracking on reads. 2) Never Include before Select. 3) Clamp page/size and always OrderBy. 4) Use filtered includes or COUNT queries instead of loading whole collections.",
            Type = PostType.Text,
            Author = david,
            Community = code,
            CreatedAt = now.AddDays(-8),
            Likes = [david, elena, lucas, maya, sofia],
            SavedBy = [elena, lucas, sofia]
        };

        var p10 = new Post
        {
            Id = Guid.NewGuid(),
            Title = "Co-op night this Friday?",
            Text = "Anyone free around 21:00 CET for a chill dungeon run or survival session?",
            Type = PostType.Text,
            Author = lucas,
            Community = gaming,
            CreatedAt = now.AddMinutes(-20),
            Likes = [lucas, sofia],
            SavedBy = []
        };

        db.Posts.AddRange(p1, p2, p3, p4, p5, p6, p7, p8, p9, p10);

        // Comments
        db.Comments.AddRange(
            new Comment { Post = p1, Author = david, Content = "Excited to be here — the dark theme is super cozy.", CreatedAt = now.AddDays(-13) },
            new Comment { Post = p1, Author = maya, Content = "Feels refreshing compared to the noisy big platforms.", CreatedAt = now.AddDays(-12) },
            new Comment { Post = p2, Author = maya, Content = "Agreed! Reading `.chat-window` instead of 15 utility classes is pure peace.", CreatedAt = now.AddDays(-1).AddHours(-12) },
            new Comment { Post = p2, Author = elena, Content = "CSS nesting really removed the last friction point of writing plain CSS.", CreatedAt = now.AddDays(-1).AddHours(-6) },
            new Comment { Post = p3, Author = sofia, Content = "The light lavender theme looks awesome too.", CreatedAt = now.AddHours(-14) },
            new Comment { Post = p4, Author = sofia, Content = "Try Outer Wilds if you somehow haven't yet. Unforgettable soundtrack.", CreatedAt = now.AddHours(-9) },
            new Comment { Post = p4, Author = david, Content = "Seconding Outer Wilds, plus Tunic for puzzles.", CreatedAt = now.AddHours(-8) },
            new Comment { Post = p5, Author = lucas, Content = "Way simpler than fighting refresh token rotation for a web SPA.", CreatedAt = now.AddHours(-4) },
            new Comment { Post = p6, Author = elena, Content = "Just checked from the balcony — Orion is crisp tonight!", CreatedAt = now.AddHours(-1) },
            new Comment { Post = p8, Author = lucas, Content = "Home - Odyssey never gets old for coding nights.", CreatedAt = now.AddDays(-4) },
            new Comment { Post = p9, Author = elena, Content = "Number 4 alone saves so much RAM on popular posts.", CreatedAt = now.AddDays(-7) },
            new Comment { Post = p9, Author = sofia, Content = "Bookmarking this checklist for future projects.", CreatedAt = now.AddDays(-6) },
            new Comment { Post = p10, Author = david, Content = "Count me in after 21:30!", CreatedAt = now.AddMinutes(-10) }
        );

        // Accepted friendships
        var f1 = new Friendship { Requester = elena, Addressee = david, Status = FriendshipStatus.Accepted, CreatedAt = now.AddDays(-40), RespondedAt = now.AddDays(-39) };
        var f2 = new Friendship { Requester = david, Addressee = maya, Status = FriendshipStatus.Accepted, CreatedAt = now.AddDays(-25), RespondedAt = now.AddDays(-24) };
        var f3 = new Friendship { Requester = elena, Addressee = maya, Status = FriendshipStatus.Accepted, CreatedAt = now.AddDays(-20), RespondedAt = now.AddDays(-19) };

        // Pending friend requests (will generate notifications)
        var pending1 = new Friendship { Requester = lucas, Addressee = elena, Status = FriendshipStatus.Pending, CreatedAt = now.AddHours(-3) };
        var pending2 = new Friendship { Requester = sofia, Addressee = david, Status = FriendshipStatus.Pending, CreatedAt = now.AddHours(-1) };

        db.Friendships.AddRange(f1, f2, f3, pending1, pending2);

        // Direct channels + messages
        var dmElenaDavid = CreateDirectChannel(elena, david, now.AddDays(-39), now.AddMinutes(-15),
            (elena, "Hey David, thanks for setting up the new OOCSS layers!", now.AddHours(-2)),
            (david, "Anytime! Build times dropped under 2 seconds with Vite 8.", now.AddHours(-1).AddMinutes(-40)),
            (elena, "Nice — let me know once the demo seed looks good.", now.AddMinutes(-15)));

        var dmDavidMaya = CreateDirectChannel(david, maya, now.AddDays(-24), now.AddHours(-6),
            (maya, "Can we slightly soften the border contrast in light mode?", now.AddHours(-7)),
            (david, "Done, tweaked --border-subtle in tokens.css.", now.AddHours(-6)));

        var dmElenaMaya = CreateDirectChannel(elena, maya, now.AddDays(-19), now.AddDays(-1),
            (elena, "Welcome aboard as a creator of Visual Craft!", now.AddDays(-2)),
            (maya, "Thank you! Excited to share design notes here.", now.AddDays(-1)));

        db.Channels.AddRange(dmElenaDavid, dmDavidMaya, dmElenaMaya);

        await db.SaveChangesAsync();

        // Notifications referencing persisted friendship IDs
        db.Notifications.AddRange(
            new Notification
            {
                UserId = elena.Id,
                ActorId = lucas.Id,
                ResourceId = pending1.Id.ToString(),
                Type = NotificationType.FriendRequest,
                IsRead = false,
                CreatedAt = now.AddHours(-3)
            },
            new Notification
            {
                UserId = david.Id,
                ActorId = sofia.Id,
                ResourceId = pending2.Id.ToString(),
                Type = NotificationType.FriendRequest,
                IsRead = false,
                CreatedAt = now.AddHours(-1)
            },
            new Notification
            {
                UserId = elena.Id,
                ActorId = david.Id,
                ResourceId = f1.Id.ToString(),
                Type = NotificationType.FriendAccepted,
                IsRead = true,
                CreatedAt = now.AddDays(-39)
            }
        );

        await db.SaveChangesAsync();
        await EnsureTestAccountAndChatFixturesAsync(db, hasher, logger);
        logger.LogInformation("Seeded Twilight demo data (5 users, 4 communities, 10 posts, 13 comments, 3 DMs, 3 notifications).");
    }

    private static async Task EnsureTestAccountAndChatFixturesAsync(
        AppDbContext db,
        IPasswordHasher<ApplicationUser> hasher,
        ILogger logger)
    {
        const string elderEmail = "elder@admin.com";
        const string elderPassword = "admin123";
        const string testEmail = "test@user.com";
        const string testPassword = "admin123";
        const string targetUserId = "4688e3dd-707c-4c66-a42c-24419e528549";
        const string targetEmail = "jandubec@gmai.com";

        var now = DateTime.UtcNow;

        var elderUser = await db.Users
            .FirstOrDefaultAsync(u => u.Email != null && u.Email.ToLower() == elderEmail);

        if (elderUser == null)
        {
            elderUser = new ApplicationUser
            {
                Id = Guid.NewGuid().ToString(),
                FirstName = "Elder",
                LastName = "Admin",
                Email = elderEmail,
                Avatar = "/twilight.png",
                About = "ElderOwl administrator account.",
                IsElderOwl = true,
                CreatedAt = now
            };
            elderUser.PasswordHash = hasher.HashPassword(elderUser, elderPassword);
            db.Users.Add(elderUser);
            await db.SaveChangesAsync();
            logger.LogInformation("Created ElderOwl admin account {Email}.", elderEmail);
        }
        else if (!elderUser.IsElderOwl)
        {
            elderUser.IsElderOwl = true;
            await db.SaveChangesAsync();
            logger.LogInformation("Ensured ElderOwl role for {Email}.", elderEmail);
        }

        var testUser = await db.Users
            .FirstOrDefaultAsync(u => u.Email != null && u.Email.ToLower() == testEmail);

        if (testUser == null)
        {
            testUser = new ApplicationUser
            {
                Id = Guid.NewGuid().ToString(),
                FirstName = "Test",
                LastName = "User",
                Email = testEmail,
                Avatar = "/avatar.png",
                About = "Local test account for Twilight Network.",
                IsElderOwl = false,
                CreatedAt = now
            };
            testUser.PasswordHash = hasher.HashPassword(testUser, testPassword);
            db.Users.Add(testUser);
            await db.SaveChangesAsync();
            logger.LogInformation("Created test account {Email}.", testEmail);
        }

        var targetUser = await db.Users
            .FirstOrDefaultAsync(u =>
                u.Id == targetUserId ||
                (u.Email != null && u.Email.ToLower() == targetEmail));

        if (targetUser == null)
        {
            logger.LogWarning("Target user {UserId} ({Email}) not found; skipping friend/chat seeding.", targetUserId, targetEmail);
            return;
        }

        var candidateEmails = new[]
        {
            testEmail,
            SentinelAdminEmail,
            "david@twilight.local",
            "maya@twilight.local"
        };

        var friends = await db.Users
            .Where(u =>
                u.Id != targetUser.Id &&
                u.Email != null &&
                candidateEmails.Contains(u.Email.ToLower()))
            .ToListAsync();

        var addedFriendships = 0;
        var addedChannels = 0;

        foreach (var friend in friends)
        {
            var hasFriendship = await db.Friendships.AnyAsync(f =>
                (f.RequesterId == targetUser.Id && f.AddresseeId == friend.Id) ||
                (f.RequesterId == friend.Id && f.AddresseeId == targetUser.Id));

            if (!hasFriendship)
            {
                db.Friendships.Add(new Friendship
                {
                    RequesterId = friend.Id,
                    AddresseeId = targetUser.Id,
                    Status = FriendshipStatus.Accepted,
                    CreatedAt = now.AddDays(-2),
                    RespondedAt = now.AddDays(-1)
                });
                addedFriendships++;
            }

            var hasDirectChannel = await db.Channels.AnyAsync(c =>
                c.Type == ChannelType.DIRECT &&
                c.Participants.Count == 2 &&
                c.Participants.Any(p => p.UserId == targetUser.Id) &&
                c.Participants.Any(p => p.UserId == friend.Id));

            if (!hasDirectChannel)
            {
                var greeting = friend.Email switch
                {
                    testEmail => "Hey! Ready to test real-time chat between test@user.com and your account.",
                    SentinelAdminEmail => "Welcome to Twilight! Let me know if you need anything.",
                    "david@twilight.local" => "Hey! Testing the new floating violet chat widget.",
                    _ => "Hi there! Love the late-night vibe here."
                };

                var reply = "Looks great — messaging works smoothly!";

                db.Channels.Add(CreateDirectChannel(
                    friend,
                    targetUser,
                    createdAt: now.AddHours(-3),
                    lastMessageAt: now.AddMinutes(-15),
                    (friend, greeting, now.AddHours(-2)),
                    (targetUser, reply, now.AddMinutes(-15))
                ));
                addedChannels++;
            }
        }

        if (addedFriendships > 0 || addedChannels > 0)
        {
            await db.SaveChangesAsync();
            logger.LogInformation(
                "Ensured chat fixtures for {TargetEmail}: +{Friendships} friendships, +{Channels} DIRECT channels.",
                targetUser.Email,
                addedFriendships,
                addedChannels);
        }
    }

    private static async Task<Dictionary<string, Category>> EnsureCategoriesAsync(AppDbContext db)
    {
        var existing = await db.Categories.ToListAsync();
        var map = existing.ToDictionary(c => c.Name, c => c, StringComparer.OrdinalIgnoreCase);

        var added = false;
        foreach (var name in DefaultCategories)
        {
            if (!map.ContainsKey(name))
            {
                var cat = new Category { Name = name };
                db.Categories.Add(cat);
                map[name] = cat;
                added = true;
            }
        }

        if (added)
            await db.SaveChangesAsync();

        return map;
    }

    private static ApplicationUser CreateUser(
        IPasswordHasher<ApplicationUser> hasher,
        string firstName,
        string lastName,
        string email,
        string avatar,
        string about,
        bool isElderOwl,
        DateTime createdAt)
    {
        var user = new ApplicationUser
        {
            Id = Guid.NewGuid().ToString(),
            FirstName = firstName,
            LastName = lastName,
            Email = email.ToLowerInvariant(),
            Avatar = avatar,
            About = about,
            IsElderOwl = isElderOwl,
            CreatedAt = createdAt
        };
        user.PasswordHash = hasher.HashPassword(user, DemoPassword);
        return user;
    }

    private static Channel CreateDirectChannel(
        ApplicationUser user1,
        ApplicationUser user2,
        DateTime createdAt,
        DateTime lastMessageAt,
        params (ApplicationUser Sender, string Text, DateTime SentAt)[] messages)
    {
        var channel = new Channel
        {
            Type = ChannelType.DIRECT,
            CreatedAt = createdAt,
            LastMessageAt = lastMessageAt,
            Participants =
            [
                new ChannelParticipant { User = user1, JoinedAt = createdAt },
                new ChannelParticipant { User = user2, JoinedAt = createdAt }
            ]
        };

        foreach (var (sender, text, sentAt) in messages)
        {
            channel.Messages.Add(new Message
            {
                Sender = sender,
                Text = text,
                Type = MessageType.TEXT,
                CreatedAt = sentAt
            });
        }

        return channel;
    }
}
