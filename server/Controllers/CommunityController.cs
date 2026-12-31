using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using server.Dto.Community;
using server.Models;
using server.Services;

namespace server.Controllers;

[ApiController]
[Route("communities")]
public class CommunitiesController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly ImageService _imageService;

    public CommunitiesController(AppDbContext context, ImageService imageService)
    {
        _context = context;
        _imageService = imageService;
    }

    private string? CurrentUserId => User.FindFirstValue("sub");
    private bool IsElderOwl => User.IsInRole("ElderOwl");

    [HttpGet("{id:guid}")]
    [ProducesResponseType(typeof(CommunityDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult> GetCommunity(Guid id)
    {
        var currentUserId = CurrentUserId;
        var isElderOwl = IsElderOwl;

        var community = await _context.Communities
            .AsNoTracking()
            .Where(c => c.Id == id)
            .Select(c => new CommunityDto
            {
                Id = c.Id,
                Name = c.Name,
                Description = c.Description,
                Image = c.Image,
                CategoryId = c.CategoryId,
                CategoryName = c.Category != null ? c.Category.Name : null,
                MembersCount = c.Members.Count,
                PostCount = c.Posts.Count,
                CanManage = isElderOwl || (currentUserId != null && (c.CreatorId == currentUserId || c.NightOwls.Any(m => m.Id == currentUserId))),
                Members = c.Members
                    .OrderBy(m => m.FirstName)
                    .ThenBy(m => m.LastName)
                    .Take(100)
                    .Select(m => new MemberDto
                    {
                        Id = m.Id,
                        FirstName = m.FirstName,
                        LastName = m.LastName,
                        Avatar = m.Avatar,
                        About = m.About,
                        FollowersCount = m.Followers.Count,
                        FollowingCount = m.Following.Count,
                        IsNightOwl = c.NightOwls.Any(mod => mod.Id == m.Id),
                        IsCreator = c.CreatorId == m.Id,
                    })
                    .ToList()
            })
            .FirstOrDefaultAsync();

        if (community == null)
            return NotFound(new { message = "Community not found." });

        return Ok(community);
    }

    [Authorize]
    [HttpPut("{id:guid}/join")]
    public async Task<ActionResult> ToggleJoin(Guid id)
    {
        var userId = CurrentUserId;
        if (userId == null) return Unauthorized();

        var community = await _context.Communities
            .Include(c => c.Members.Where(u => u.Id == userId))
            .FirstOrDefaultAsync(c => c.Id == id);

        if (community == null) return NotFound();

        var existingMember = community.Members.FirstOrDefault();
        if (existingMember != null)
        {
            if (community.CreatorId == userId)
                return BadRequest(new { message = "Community creator cannot leave their own community." });

            community.Members.Remove(existingMember);
        }
        else
        {
            var u = await _context.Users.FindAsync(userId);
            if (u == null) return Unauthorized();
            community.Members.Add(u);
        }

        await _context.SaveChangesAsync();
        return Ok();
    }

    [HttpGet]
    [ProducesResponseType(typeof(List<CommunityDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult> GetCommunities(
        [FromQuery] string? userId,
        [FromQuery] string? name,
        [FromQuery] int page = 0,
        [FromQuery] int size = 20)
    {
        var currentUserId = CurrentUserId;
        var isElderOwl = IsElderOwl;
        page = Math.Max(0, page);
        size = Math.Clamp(size, 1, 50);

        var query = _context.Communities.AsNoTracking();

        if (!string.IsNullOrEmpty(userId))
            query = query.Where(c => c.Members.Any(m => m.Id == userId));
        if (!string.IsNullOrWhiteSpace(name))
        {
            var term = name.Trim();
            if (term.Length > 100) term = term[..100];
            var escaped = term.Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_");
            query = query.Where(c => EF.Functions.ILike(c.Name, $"%{escaped}%", "\\"));
        }

        var communities = await query
            .OrderBy(c => c.Name)
            .ThenBy(c => c.Id)
            .Skip(page * size)
            .Take(size)
            .Select(c => new CommunityDto
            {
                Id = c.Id,
                Name = c.Name,
                Description = c.Description,
                Image = c.Image,
                CategoryId = c.CategoryId,
                CategoryName = c.Category != null ? c.Category.Name : null,
                MembersCount = c.Members.Count,
                PostCount = c.Posts.Count,
                CanManage = isElderOwl || (currentUserId != null && (c.CreatorId == currentUserId || c.NightOwls.Any(m => m.Id == currentUserId))),
                Members = new List<MemberDto>()
            })
            .ToListAsync();

        return Ok(communities);
    }

    [Authorize]
    [EnableRateLimiting("upload")]
    [HttpPost("create")]
    public async Task<ActionResult> Create([FromForm] CreateCommunityDto dto)
    {
        var userId = CurrentUserId;
        if (userId == null) return Unauthorized();

        var user = await _context.Users.FindAsync(userId);
        if (user == null) return Unauthorized();

        var trimmedName = dto.Name.Trim();
        if (trimmedName.Length < 3)
            return BadRequest(new { message = "Community name must be at least 3 characters." });

        var categoryExists = await _context.Categories.AsNoTracking().AnyAsync(c => c.Id == dto.CategoryId);
        if (!categoryExists)
            return BadRequest(new { message = "Selected category does not exist." });

        var loweredName = trimmedName.ToLower();
        if (await _context.Communities.AsNoTracking().AnyAsync(c => c.Name.ToLower() == loweredName))
            return Conflict(new { message = "A community with this name already exists." });

        string? uploadedImagePath = null;
        string imagePath = $"/uploads/communities/community{Random.Shared.Next(1, 4)}.png";

        if (dto.Image != null)
        {
            try
            {
                uploadedImagePath = await _imageService.SaveImageAsync(dto.Image, "communities");
                imagePath = uploadedImagePath;
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        var community = new Community
        {
            Name = trimmedName,
            Description = dto.Description?.Trim(),
            CategoryId = dto.CategoryId,
            CreatorId = userId,
            Image = imagePath,
        };

        community.Members.Add(user);
        _context.Communities.Add(community);

        try
        {
            await _context.SaveChangesAsync();
        }
        catch (DbUpdateException)
        {
            if (uploadedImagePath != null)
                _imageService.DeleteImage(uploadedImagePath);

            return Conflict(new { message = "A community with this name already exists." });
        }

        return CreatedAtAction(nameof(GetCommunity), new { id = community.Id }, new { id = community.Id });
    }

    public class UpdateCommunityDto
    {
        public string Name { get; set; } = string.Empty;
        public string? Description { get; set; }
        public int? CategoryId { get; set; }
        public IFormFile? Image { get; set; }
    }

    [Authorize]
    [EnableRateLimiting("upload")]
    [HttpPut("{id:guid}")]
    public async Task<ActionResult> Update(Guid id, [FromForm] UpdateCommunityDto dto)
    {
        var userId = CurrentUserId;
        if (userId == null) return Unauthorized();

        var community = await _context.Communities
            .Include(c => c.NightOwls.Where(m => m.Id == userId))
            .FirstOrDefaultAsync(c => c.Id == id);

        if (community == null)
            return NotFound(new { message = "Community not found." });

        var canManage = IsElderOwl || community.CreatorId == userId || community.NightOwls.Count > 0;
        if (!canManage)
            return Forbid();

        var trimmedName = dto.Name.Trim();
        if (trimmedName.Length < 3 || trimmedName.Length > 60)
            return BadRequest(new { message = "Community name must be between 3 and 60 characters." });

        var duplicate = await _context.Communities
            .AsNoTracking()
            .AnyAsync(c => c.Id != id && c.Name.ToLower() == trimmedName.ToLower());

        if (duplicate)
            return Conflict(new { message = "A community with this name already exists." });

        if (dto.CategoryId.HasValue)
        {
            var categoryExists = await _context.Categories
                .AsNoTracking()
                .AnyAsync(c => c.Id == dto.CategoryId.Value);
            if (!categoryExists)
                return BadRequest(new { message = "Selected category does not exist." });
        }

        string? previousImage = null;
        string? uploadedImagePath = null;
        if (dto.Image != null && dto.Image.Length > 0)
        {
            try
            {
                uploadedImagePath = await _imageService.SaveImageAsync(dto.Image, "communities");
                previousImage = community.Image;
                community.Image = uploadedImagePath;
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        community.Name = trimmedName;
        community.Description = string.IsNullOrWhiteSpace(dto.Description) ? null : dto.Description.Trim();
        community.CategoryId = dto.CategoryId;

        try
        {
            await _context.SaveChangesAsync();
        }
        catch (DbUpdateException)
        {
            if (uploadedImagePath != null)
            {
                try { _imageService.DeleteImage(uploadedImagePath); } catch { }
            }
            return Conflict(new { message = "A community with this name already exists." });
        }

        if (!string.IsNullOrEmpty(previousImage) && previousImage.StartsWith("/uploads/", StringComparison.OrdinalIgnoreCase))
        {
            try { _imageService.DeleteImage(previousImage); } catch { }
        }

        return await GetCommunity(id);
    }

    [Authorize]
    [HttpDelete("{id:guid}")]
    public async Task<ActionResult> Delete(Guid id)
    {
        var userId = CurrentUserId;
        if (userId == null) return Unauthorized();

        var community = await _context.Communities.FirstOrDefaultAsync(c => c.Id == id);
        if (community == null)
            return NotFound(new { message = "Community not found." });

        if (community.CreatorId != userId && !IsElderOwl)
            return Forbid();

        var imageUrl = community.Image;
        _context.Communities.Remove(community);
        await _context.SaveChangesAsync();

        if (!string.IsNullOrEmpty(imageUrl) && imageUrl.StartsWith("/uploads/", StringComparison.OrdinalIgnoreCase))
        {
            try { _imageService.DeleteImage(imageUrl); } catch { }
        }

        return NoContent();
    }

    [Authorize]
    [HttpPut("{id:guid}/moderators/{memberId}")]
    public async Task<ActionResult> ToggleModerator(Guid id, string memberId)
    {
        var userId = CurrentUserId;
        if (userId == null) return Unauthorized();

        var community = await _context.Communities
            .Include(c => c.Members.Where(m => m.Id == memberId))
            .Include(c => c.NightOwls.Where(m => m.Id == memberId))
            .FirstOrDefaultAsync(c => c.Id == id);

        if (community == null)
            return NotFound(new { message = "Community not found." });

        if (community.CreatorId != userId && !IsElderOwl)
            return Forbid();

        if (community.CreatorId == memberId)
            return BadRequest(new { message = "Community creator already has full permissions." });

        var member = community.Members.FirstOrDefault();
        if (member == null)
            return NotFound(new { message = "User is not a member of this community." });

        var existingMod = community.NightOwls.FirstOrDefault();
        bool isNightOwl;
        if (existingMod != null)
        {
            community.NightOwls.Remove(existingMod);
            isNightOwl = false;
        }
        else
        {
            community.NightOwls.Add(member);
            isNightOwl = true;
        }

        await _context.SaveChangesAsync();
        return Ok(new { isNightOwl });
    }

    [Authorize]
    [HttpDelete("{id:guid}/members/{memberId}")]
    public async Task<ActionResult> KickMember(Guid id, string memberId)
    {
        var userId = CurrentUserId;
        if (userId == null) return Unauthorized();

        var community = await _context.Communities
            .Include(c => c.Members.Where(m => m.Id == memberId))
            .Include(c => c.NightOwls.Where(m => m.Id == memberId || m.Id == userId))
            .FirstOrDefaultAsync(c => c.Id == id);

        if (community == null)
            return NotFound(new { message = "Community not found." });

        var isCreatorOrAdmin = IsElderOwl || community.CreatorId == userId;
        var callerIsMod = community.NightOwls.Any(m => m.Id == userId);

        if (!isCreatorOrAdmin && !callerIsMod)
            return Forbid();

        if (community.CreatorId == memberId)
            return BadRequest(new { message = "Cannot remove the community creator." });

        var member = community.Members.FirstOrDefault();
        if (member == null)
            return NotFound(new { message = "User is not a member of this community." });

        var targetMod = community.NightOwls.FirstOrDefault(m => m.Id == memberId);
        if (targetMod != null && !isCreatorOrAdmin)
            return Forbid();

        if (targetMod != null)
            community.NightOwls.Remove(targetMod);

        community.Members.Remove(member);
        await _context.SaveChangesAsync();

        return NoContent();
    }
}
