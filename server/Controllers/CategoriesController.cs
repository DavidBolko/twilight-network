using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using server;
using server.Models;

public class CategoryUpsertDto
{
    [Required(ErrorMessage = "Category name is required.")]
    [MinLength(2, ErrorMessage = "Category name must be at least 2 characters.")]
    [MaxLength(50, ErrorMessage = "Category name cannot exceed 50 characters.")]
    public string Name { get; set; } = string.Empty;
}

[ApiController]
[Route("categories")]
public class CategoriesController : ControllerBase
{
    private readonly AppDbContext _context;

    public CategoriesController(AppDbContext context) => _context = context;

    [HttpGet]
    public async Task<ActionResult> GetCategories()
    {
        var categories = await _context.Categories
            .AsNoTracking()
            .OrderBy(c => c.Name)
            .Select(c => new { id = c.Id, name = c.Name })
            .ToListAsync();

        return Ok(categories);
    }

    [Authorize(Roles = "ElderOwl")]
    [HttpPost]
    public async Task<ActionResult> CreateCategory([FromBody] CategoryUpsertDto dto)
    {
        var name = dto.Name.Trim();
        if (name.Length < 2)
            return BadRequest(new { message = "Category name must be at least 2 characters." });

        var exists = await _context.Categories
            .AsNoTracking()
            .AnyAsync(c => c.Name.ToLower() == name.ToLower());

        if (exists)
            return Conflict(new { message = "A category with this name already exists." });

        var category = new Category { Name = name };
        _context.Categories.Add(category);
        await _context.SaveChangesAsync();

        return StatusCode(StatusCodes.Status201Created, new { id = category.Id, name = category.Name });
    }

    [Authorize(Roles = "ElderOwl")]
    [HttpPut("{id:int}")]
    public async Task<ActionResult> UpdateCategory(int id, [FromBody] CategoryUpsertDto dto)
    {
        var name = dto.Name.Trim();
        if (name.Length < 2)
            return BadRequest(new { message = "Category name must be at least 2 characters." });

        var category = await _context.Categories.FirstOrDefaultAsync(c => c.Id == id);
        if (category == null)
            return NotFound(new { message = "Category not found." });

        var duplicate = await _context.Categories
            .AsNoTracking()
            .AnyAsync(c => c.Id != id && c.Name.ToLower() == name.ToLower());

        if (duplicate)
            return Conflict(new { message = "A category with this name already exists." });

        category.Name = name;
        await _context.SaveChangesAsync();

        return Ok(new { id = category.Id, name = category.Name });
    }

    [Authorize(Roles = "ElderOwl")]
    [HttpDelete("{id:int}")]
    public async Task<ActionResult> DeleteCategory(int id)
    {
        var category = await _context.Categories.FirstOrDefaultAsync(c => c.Id == id);
        if (category == null)
            return NotFound(new { message = "Category not found." });

        await _context.Communities
            .Where(c => c.CategoryId == id)
            .ExecuteUpdateAsync(s => s.SetProperty(c => c.CategoryId, (int?)null));

        _context.Categories.Remove(category);
        await _context.SaveChangesAsync();

        return NoContent();
    }
}
