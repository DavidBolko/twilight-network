using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using server;
using server.Dto.Comment;
using server.Models;

[ApiController]
[Route("comments")]
public class CommentsController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly IHubContext<NotificationHub> _notificationHub;

    public CommentsController(AppDbContext context, IHubContext<NotificationHub> notificationHub)
    {
        _context = context;
        _notificationHub = notificationHub;
    }

    [HttpGet("{postId:guid}")]
    public async Task<ActionResult<IEnumerable<object>>> GetComments(
        Guid postId,
        [FromQuery] int page = 0,
        [FromQuery] int size = 50)
    {
        page = Math.Max(0, page);
        size = Math.Clamp(size, 1, 50);

        var comments = await _context.Comments
            .AsNoTracking()
            .Where(c => c.PostId == postId && !c.Post.IsDeleted)
            .OrderByDescending(c => c.CreatedAt)
            .ThenByDescending(c => c.Id)
            .Skip(page * size)
            .Take(size)
            .Select(c => new
            {
                c.Id,
                c.Content,
                c.CreatedAt,
                Author = new
                {
                    id = c.Author.Id,
                    firstName = c.Author.FirstName,
                    lastName = c.Author.LastName,
                    avatar = c.Author.Avatar
                }
            })
            .ToListAsync();

        return Ok(comments);
    }

    [Authorize]
    [HttpPost]
    public async Task<ActionResult> CreateComment([FromBody] CreateCommentDto data)
    {
        var userId = User.FindFirstValue("sub");
        if (string.IsNullOrEmpty(userId)) return Unauthorized();

        var trimmedContent = data.Content.Trim();
        if (string.IsNullOrEmpty(trimmedContent))
            return BadRequest(new { message = "Comment cannot be empty." });

        var author = await _context.Users
            .AsNoTracking()
            .Where(u => u.Id == userId)
            .Select(u => new
            {
                id = u.Id,
                firstName = u.FirstName,
                lastName = u.LastName,
                avatar = u.Avatar
            })
            .FirstOrDefaultAsync();

        if (author == null) return Unauthorized(new { message = "User not found." });

        var postAuthorId = await _context.Posts
            .AsNoTracking()
            .Where(p => p.Id == data.PostId)
            .Select(p => p.AuthorId)
            .FirstOrDefaultAsync();

        if (postAuthorId == null) return NotFound(new { message = "Post not found." });

        var comment = new Comment
        {
            Content = trimmedContent,
            PostId = data.PostId,
            AuthorId = userId,
            CreatedAt = DateTime.UtcNow
        };

        _context.Comments.Add(comment);
        await _context.SaveChangesAsync();

        if (postAuthorId != userId)
        {
            var notification = new Notification
            {
                UserId = postAuthorId,
                ActorId = userId,
                ResourceId = data.PostId.ToString(),
                Type = NotificationType.PostComment,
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
                    Id = author.id,
                    FullName = $"{author.firstName} {author.lastName}".Trim(),
                    Avatar = author.avatar,
                },
            };

            await _notificationHub.Clients
                .User(postAuthorId)
                .SendAsync("NewNotification", notificationDto);
        }

        var result = new
        {
            comment.Id,
            comment.Content,
            comment.CreatedAt,
            Author = author
        };

        return CreatedAtAction(nameof(GetComments), new { postId = data.PostId }, result);
    }

    [Authorize]
    [HttpPut("{id:long}")]
    public async Task<ActionResult> UpdateComment(long id, [FromBody] UpdateCommentDto data)
    {
        var userId = User.FindFirstValue("sub");
        if (string.IsNullOrEmpty(userId)) return Unauthorized();
        var isElderOwl = User.IsInRole("ElderOwl");

        var trimmedContent = data.Content.Trim();
        if (string.IsNullOrEmpty(trimmedContent))
            return BadRequest(new { message = "Comment cannot be empty." });

        var comment = await _context.Comments.FirstOrDefaultAsync(c => c.Id == id && !c.Post.IsDeleted);
        if (comment == null) return NotFound(new { message = "Comment not found." });

        if (comment.AuthorId != userId && !isElderOwl)
            return Forbid();

        comment.Content = trimmedContent;
        comment.UpdatedAt = DateTime.UtcNow;

        await _context.SaveChangesAsync();

        return Ok(new { message = "Comment updated successfully" });
    }

    [Authorize]
    [HttpDelete("{id:long}")]
    public async Task<ActionResult> DeleteComment(long id)
    {
        var userId = User.FindFirstValue("sub");
        if (string.IsNullOrEmpty(userId)) return Unauthorized();
        var isElderOwl = User.IsInRole("ElderOwl");

        var comment = await _context.Comments
            .Include(c => c.Post)
            .FirstOrDefaultAsync(c => c.Id == id && !c.Post.IsDeleted);
        if (comment == null) return NotFound(new { message = "Comment not found." });

        if (comment.AuthorId != userId && !isElderOwl)
        {
            var communityId = comment.Post.CommunityId;
            var isCommunityModerator = communityId.HasValue && await _context.Communities
                .AsNoTracking()
                .AnyAsync(c =>
                    c.Id == communityId.Value &&
                    (c.CreatorId == userId || c.NightOwls.Any(m => m.Id == userId)));

            if (!isCommunityModerator)
                return Forbid();
        }

        comment.IsDeleted = true;
        await _context.SaveChangesAsync();

        return Ok(new { message = "Comment deleted successfully" });
    }
}
