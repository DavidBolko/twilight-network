public class CurrentUserDto
{
    public string Id { get; set; } = null!;
    public string? Email { get; set; }
    public string? FirstName { get; set; }
    public string? LastName { get; set; }
    public string? Avatar { get; set; }
    public string? About { get; set; }
    public bool IsElderOwl { get; set; }
}
