using System.ComponentModel.DataAnnotations;

public class SendMessageDto
{
    [Required(ErrorMessage = "Message text is required.")]
    [MaxLength(2000, ErrorMessage = "Message too long (max 2000 characters).")]
    public string Text { get; set; } = string.Empty;
}
