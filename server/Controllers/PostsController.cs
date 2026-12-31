using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using server.Dto.Posts;
using server.Models;
using server.Services;

namespace server.Controllers;

[ApiController]
[Route("posts")]
public class PostsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly ImageService _imageService;
    private readonly IHubContext<NotificationHub> _notificationHub;

    public PostsController(
        AppDbContext db,
        ImageService imageService,
        IHubContext<NotificationHub> notificationHub)
    {
        _db = db;
        _imageService = imageService;
        _notificationHub = notificationHub;
    }

    [HttpPost]
    [Authorize]
    [EnableRateLimiting("upload")]
    public async Task<IActionResult> CreatePost([FromForm] CreatePostDto data)
    {
        var authorId = User.FindFirstValue("sub");
        if (authorId == null)
            return Unauthorized();

        var authorExists = await _db.Users.AsNoTracking().AnyAsync(u => u.Id == authorId);
        if (!authorExists)
            return Unauthorized(new { message = "User not provisioned. Please call /users/me first." });

        if (data.CommunityId.HasValue)
        {
            var community = await _db.Communities
                .AsNoTracking()
                .Where(c => c.Id == data.CommunityId.Value)
                .Select(c => new
                {
                    IsMember = c.Members.Any(m => m.Id == authorId) || c.CreatorId == authorId
                })
                .FirstOrDefaultAsync();

            if (community == null)
                return BadRequest(new { message = "Community doesn't exist." });

            if (!community.IsMember)
                return Forbid();
        }

        var images = data.Images ?? [];
        var hasImages = images.Count > 0;
        var hasText = !string.IsNullOrWhiteSpace(data.Text);

        if (!hasImages && !hasText)
        {
            return BadRequest(new
            {
                message = "Text is required when there are no images."
            });
        }

        try
        {
            _imageService.ValidateImages(images);
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }

        var savedUrls = new List<string>(images.Count);
        if (hasImages)
        {
            try
            {
                foreach (var file in images)
                {
                    savedUrls.Add(await _imageService.SaveImageAsync(file, "posts"));
                }
            }
            catch (InvalidOperationException ex)
            {
                foreach (var url in savedUrls)
                    _imageService.DeleteImage(url);
                return BadRequest(new { message = ex.Message });
            }
            catch
            {
                foreach (var url in savedUrls)
                    _imageService.DeleteImage(url);
                return BadRequest(new { message = "Invalid image file." });
            }
        }

        var post = new Post
        {
            Title = string.IsNullOrWhiteSpace(data.Title) ? null : data.Title.Trim(),
            Text = string.IsNullOrWhiteSpace(data.Text) ? null : data.Text.Trim(),
            Type = hasImages ? PostType.Image : PostType.Text,
            CommunityId = data.CommunityId,
            AuthorId = authorId,
            CreatedAt = DateTime.UtcNow
        };

        for (var i = 0; i < savedUrls.Count; i++)
        {
            post.ImagePosts.Add(new ImagePost
            {
                Url = savedUrls[i],
                Position = i
            });
        }

        _db.Posts.Add(post);

        try
        {
            await _db.SaveChangesAsync();
        }
        catch
        {
            foreach (var url in savedUrls)
                _imageService.DeleteImage(url);
            throw;
        }

        return CreatedAtAction(
            nameof(GetPost),
            new { id = post.Id },
            new
            {
                id = post.Id,
                message = "Post created successfully"
            }
        );
    }

    [HttpGet("{id:guid}")]
    [ProducesResponseType(typeof(PostDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetPost(Guid id)
    {
        var currentUserId = User.FindFirstValue("sub");

        var post = await _db.Posts
            .AsNoTracking()
            .Where(p => p.Id == id)
            .Select(p => new PostDto
            {
                Id = p.Id,
                Title = p.Title,
                Text = p.Text,
                Type = p.Type.ToString(),
                CreatedAt = p.CreatedAt,
                LikesCount = p.Likes.Count,
                CommentsCount = p.Comments.Count,
                IsLiked = currentUserId != null && p.Likes.Any(u => u.Id == currentUserId),
                IsSaved = currentUserId != null && p.SavedBy.Any(u => u.Id == currentUserId),
                Images = p.ImagePosts
                    .OrderBy(i => i.Position)
                    .Select(i => i.Url)
                    .ToList(),
                Author = new AuthorDto
                {
                    Id = p.Author.Id,
                    FullName = $"{p.Author.FirstName} {p.Author.LastName}".Trim(),
                    Avatar = p.Author.Avatar
                },
                Community = p.Community != null
                    ? new CommunitySummaryDto
                    {
                        Id = p.Community.Id,
                        Name = p.Community.Name,
                        Image = p.Community.Image
                    }
                    : null
            })
            .FirstOrDefaultAsync();

        if (post == null)
            return NotFound();

        return Ok(post);
    }

    [HttpGet]
    [ProducesResponseType(typeof(List<PostDto>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetPosts([FromQuery] PostQueryParameters queryParams)
    {
        var currentUserId = User.FindFirstValue("sub");
        var page = Math.Max(0, queryParams.Page);
        var size = Math.Clamp(queryParams.Size, 1, 50);

        var query = _db.Posts.AsNoTracking();

        if (queryParams.CommunityId.HasValue)
        {
            query = query.Where(p => p.CommunityId == queryParams.CommunityId.Value);
        }

        if (queryParams.Saved)
        {
            if (currentUserId == null)
                return Unauthorized();

            query = query.Where(p => p.SavedBy.Any(u => u.Id == currentUserId));
        }

        if (!string.IsNullOrEmpty(queryParams.AuthorId))
        {
            query = query.Where(p => p.AuthorId == queryParams.AuthorId);
        }

        if (!string.IsNullOrWhiteSpace(queryParams.Query))
        {
            var term = queryParams.Query.Trim();
            if (term.Length > 100) term = term[..100];
            var escaped = term.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");
            query = query.Where(p =>
                EF.Functions.ToTsVector("simple", (p.Title ?? "") + " " + (p.Text ?? ""))
                    .Matches(EF.Functions.WebSearchToTsQuery("simple", term)) ||
                (p.Title != null && EF.Functions.ILike(p.Title, $"%{escaped}%", "\\")) ||
                (p.Text != null && EF.Functions.ILike(p.Text, $"%{escaped}%", "\\")));
        }

        if (!string.Equals(queryParams.Time, "all", StringComparison.OrdinalIgnoreCase))
        {
            var timeLimit = queryParams.Time.ToLowerInvariant() switch
            {
                "hour" => DateTime.UtcNow.AddHours(-1),
                "day" => DateTime.UtcNow.AddDays(-1),
                "week" => DateTime.UtcNow.AddDays(-7),
                "month" => DateTime.UtcNow.AddMonths(-1),
                "year" => DateTime.UtcNow.AddYears(-1),
                _ => DateTime.MinValue
            };

            if (timeLimit != DateTime.MinValue)
                query = query.Where(p => p.CreatedAt >= timeLimit);
        }

        var isNewSort = string.Equals(queryParams.Sort, "new", StringComparison.OrdinalIgnoreCase);
        var useCursor = isNewSort && queryParams.BeforeCreatedAt.HasValue && queryParams.BeforeId.HasValue;

        if (useCursor)
        {
            var beforeAt = DateTime.SpecifyKind(queryParams.BeforeCreatedAt!.Value, DateTimeKind.Utc);
            var beforeId = queryParams.BeforeId!.Value;
            query = query.Where(p =>
                p.CreatedAt < beforeAt ||
                (p.CreatedAt == beforeAt && p.Id.CompareTo(beforeId) < 0));
        }

        query = queryParams.Sort.ToLowerInvariant() switch
        {
            "new" => query.OrderByDescending(p => p.CreatedAt).ThenByDescending(p => p.Id),
            "top" => query.OrderByDescending(p => p.Likes.Count).ThenByDescending(p => p.CreatedAt).ThenByDescending(p => p.Id),
            "hot" => query.OrderByDescending(p => p.Likes.Count).ThenByDescending(p => p.CreatedAt).ThenByDescending(p => p.Id),
            _ => query.OrderByDescending(p => p.CreatedAt).ThenByDescending(p => p.Id)
        };

        if (!useCursor)
        {
            query = query.Skip(page * size);
        }

        var posts = await query
            .Take(size)
            .Select(p => new PostDto
            {
                Id = p.Id,
                Title = p.Title,
                Text = p.Text,
                Type = p.Type.ToString(),
                CreatedAt = p.CreatedAt,
                LikesCount = p.Likes.Count,
                CommentsCount = p.Comments.Count,
                IsLiked = currentUserId != null && p.Likes.Any(u => u.Id == currentUserId),
                IsSaved = currentUserId != null && p.SavedBy.Any(u => u.Id == currentUserId),
                Images = p.ImagePosts
                    .OrderBy(i => i.Position)
                    .Select(i => i.Url)
                    .ToList(),
                Author = new AuthorDto
                {
                    Id = p.Author.Id,
                    FullName = $"{p.Author.FirstName} {p.Author.LastName}".Trim(),
                    Avatar = p.Author.Avatar
                },
                Community = p.Community != null
                    ? new CommunitySummaryDto
                    {
                        Id = p.Community.Id,
                        Name = p.Community.Name,
                        Image = p.Community.Image
                    }
                    : null
            })
            .ToListAsync();

        return Ok(posts);
    }

    [HttpPut("{id:guid}/like")]
    [Authorize]
    public async Task<IActionResult> ToggleLike(Guid id)
    {
        var userId = User.FindFirstValue("sub");
        if (userId == null)
            return Unauthorized();

        var post = await _db.Posts
            .Include(p => p.Likes.Where(u => u.Id == userId))
            .FirstOrDefaultAsync(p => p.Id == id);

        if (post == null)
            return NotFound();

        var existingUser = post.Likes.FirstOrDefault();
        bool liked;
        if (existingUser != null)
        {
            post.Likes.Remove(existingUser);
            liked = false;
        }
        else
        {
            var user = await _db.Users.FindAsync(userId);
            if (user == null)
                return Unauthorized();

            post.Likes.Add(user);
            liked = true;
        }

        await _db.SaveChangesAsync();

        if (liked && post.AuthorId != userId)
        {
            var resourceId = post.Id.ToString();
            var hasUnreadLike = await _db.Notifications
                .AsNoTracking()
                .AnyAsync(n =>
                    n.UserId == post.AuthorId &&
                    n.ActorId == userId &&
                    n.ResourceId == resourceId &&
                    n.Type == NotificationType.PostLiked &&
                    !n.IsRead);

            if (!hasUnreadLike)
            {
                var notification = new Notification
                {
                    UserId = post.AuthorId,
                    ActorId = userId,
                    ResourceId = resourceId,
                    Type = NotificationType.PostLiked,
                };

                _db.Notifications.Add(notification);
                await _db.SaveChangesAsync();

                var actor = await _db.Users
                    .AsNoTracking()
                    .Where(u => u.Id == userId)
                    .Select(u => new AuthorDto
                    {
                        Id = u.Id,
                        FullName = $"{u.FirstName} {u.LastName}".Trim(),
                        Avatar = u.Avatar,
                    })
                    .FirstOrDefaultAsync();

                var notificationDto = new NotificationDto
                {
                    Id = notification.Id,
                    Type = notification.Type.ToString(),
                    IsRead = notification.IsRead,
                    CreatedAt = notification.CreatedAt,
                    ResourceId = notification.ResourceId,
                    Actor = actor,
                };

                await _notificationHub.Clients
                    .User(post.AuthorId)
                    .SendAsync("NewNotification", notificationDto);
            }
        }

        var likesCount = await _db.Posts
            .AsNoTracking()
            .Where(p => p.Id == id)
            .Select(p => p.Likes.Count)
            .FirstAsync();

        return Ok(new
        {
            liked,
            likesCount
        });
    }

    [HttpPut("{id:guid}/save")]
    [Authorize]
    public async Task<IActionResult> ToggleSave(Guid id)
    {
        var userId = User.FindFirstValue("sub");
        if (userId == null)
            return Unauthorized();

        var post = await _db.Posts
            .Include(p => p.SavedBy.Where(u => u.Id == userId))
            .FirstOrDefaultAsync(p => p.Id == id);

        if (post == null)
            return NotFound();

        var existingUser = post.SavedBy.FirstOrDefault();
        bool saved;
        if (existingUser != null)
        {
            post.SavedBy.Remove(existingUser);
            saved = false;
        }
        else
        {
            var user = await _db.Users.FindAsync(userId);
            if (user == null)
                return Unauthorized();

            post.SavedBy.Add(user);
            saved = true;
        }

        await _db.SaveChangesAsync();

        return Ok(new { saved });
    }

    [HttpDelete("{id:guid}")]
    [Authorize]
    public async Task<IActionResult> DeletePost(Guid id)
    {
        var userId = User.FindFirstValue("sub");
        if (userId == null)
            return Unauthorized();

        var isElderOwl = User.IsInRole("ElderOwl");

        var post = await _db.Posts
            .Include(p => p.ImagePosts)
            .FirstOrDefaultAsync(p => p.Id == id);
        if (post == null)
            return NotFound();

        if (post.AuthorId != userId && !isElderOwl)
        {
            var isCommunityModerator = post.CommunityId.HasValue && await _db.Communities
                .AsNoTracking()
                .AnyAsync(c =>
                    c.Id == post.CommunityId.Value &&
                    (c.CreatorId == userId || c.NightOwls.Any(m => m.Id == userId)));

            if (!isCommunityModerator)
                return Forbid();
        }

        var imageUrls = post.ImagePosts.Select(i => i.Url).ToList();
        post.IsDeleted = true;
        post.UpdatedAt = DateTime.UtcNow;

        await _db.SaveChangesAsync();

        foreach (var url in imageUrls)
        {
            try
            {
                _imageService.DeleteImage(url);
            }
            catch
            {
                // Ignore individual file cleanup failure after DB commit
            }
        }

        return NoContent();
    }

    [HttpPut("{id:guid}")]
    [Authorize]
    [EnableRateLimiting("upload")]
    public async Task<IActionResult> UpdatePost(Guid id, [FromForm] UpdatePostDto data)
    {
        var userId = User.FindFirstValue("sub");
        if (userId == null)
            return Unauthorized();

        var post = await _db.Posts
            .Include(p => p.ImagePosts)
            .FirstOrDefaultAsync(p => p.Id == id);

        if (post == null)
            return NotFound();

        if (post.AuthorId != userId)
            return Forbid();

        var removeList = data.RemoveImages ?? [];
        var imagesToRemove = post.ImagePosts
            .Where(i => removeList.Contains(i.Url))
            .ToList();

        var remainingImages = post.ImagePosts
            .Where(i => !imagesToRemove.Contains(i))
            .OrderBy(i => i.Position)
            .ToList();

        var newImages = data.Images ?? [];
        var finalImageCount = remainingImages.Count + newImages.Count;

        if (finalImageCount > 10)
            return BadRequest(new { message = "Maximum number of images is 10." });

        if (data.Title != null)
        {
            var trimmedTitle = data.Title.Trim();
            if (trimmedTitle.Length > 300)
                return BadRequest(new { message = "Title too long (max 300)." });
            post.Title = string.IsNullOrWhiteSpace(trimmedTitle) ? null : trimmedTitle;
        }

        var trimmedText = data.Text?.Trim();

        if (string.IsNullOrWhiteSpace(trimmedText) && finalImageCount == 0)
            return BadRequest(new { message = "Post cannot be empty." });

        if (trimmedText?.Length > 2000)
            return BadRequest(new { message = "Text too long (max 2000)." });

        try
        {
            _imageService.ValidateImages(newImages);
        }
        catch (InvalidOperationException ex)
        {
            return BadRequest(new { message = ex.Message });
        }

        var savedNewUrls = new List<string>(newImages.Count);
        try
        {
            foreach (var file in newImages)
            {
                savedNewUrls.Add(await _imageService.SaveImageAsync(file, "posts"));
            }
        }
        catch (InvalidOperationException ex)
        {
            foreach (var url in savedNewUrls)
                _imageService.DeleteImage(url);
            return BadRequest(new { message = ex.Message });
        }
        catch
        {
            foreach (var url in savedNewUrls)
                _imageService.DeleteImage(url);
            return BadRequest(new { message = "Invalid image file." });
        }

        var urlsToDeleteAfterCommit = imagesToRemove.Select(i => i.Url).ToList();

        post.Text = string.IsNullOrWhiteSpace(trimmedText) ? null : trimmedText;
        post.Type = finalImageCount > 0 ? PostType.Image : PostType.Text;
        post.UpdatedAt = DateTime.UtcNow;

        _db.ImagePosts.RemoveRange(imagesToRemove);

        for (var i = 0; i < remainingImages.Count; i++)
        {
            remainingImages[i].Position = i;
        }

        for (var i = 0; i < savedNewUrls.Count; i++)
        {
            _db.ImagePosts.Add(new ImagePost
            {
                PostId = post.Id,
                Url = savedNewUrls[i],
                Position = remainingImages.Count + i
            });
        }

        try
        {
            await _db.SaveChangesAsync();
        }
        catch
        {
            foreach (var url in savedNewUrls)
                _imageService.DeleteImage(url);
            throw;
        }

        foreach (var oldUrl in urlsToDeleteAfterCommit)
        {
            _imageService.DeleteImage(oldUrl);
        }

        var updatedPost = await _db.Posts
            .AsNoTracking()
            .Where(p => p.Id == id)
            .Select(p => new PostDto
            {
                Id = p.Id,
                Title = p.Title,
                Text = p.Text,
                Type = p.Type.ToString(),
                CreatedAt = p.CreatedAt,
                LikesCount = p.Likes.Count,
                CommentsCount = p.Comments.Count,
                IsLiked = p.Likes.Any(u => u.Id == userId),
                IsSaved = p.SavedBy.Any(u => u.Id == userId),
                Images = p.ImagePosts
                    .OrderBy(i => i.Position)
                    .Select(i => i.Url)
                    .ToList(),
                Author = new AuthorDto
                {
                    Id = p.Author.Id,
                    FullName = $"{p.Author.FirstName} {p.Author.LastName}".Trim(),
                    Avatar = p.Author.Avatar
                },
                Community = p.Community != null
                    ? new CommunitySummaryDto
                    {
                        Id = p.Community.Id,
                        Name = p.Community.Name,
                        Image = p.Community.Image
                    }
                    : null
            })
            .FirstAsync();

        return Ok(updatedPost);
    }
}
