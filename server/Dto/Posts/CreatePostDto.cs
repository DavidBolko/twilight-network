using System.ComponentModel.DataAnnotations;

namespace server.Dto.Posts;

public class CreatePostDto
{
    [MaxLength(300, ErrorMessage = "Title too long (max 300).")]
    public string? Title { get; set; }

    [MaxLength(2000, ErrorMessage = "Text too long (max 2000).")]
    public string? Text { get; set; }

    public PostType Type { get; set; }

    public Guid? CommunityId { get; set; }

    public List<IFormFile> Images { get; set; } = [];
}
