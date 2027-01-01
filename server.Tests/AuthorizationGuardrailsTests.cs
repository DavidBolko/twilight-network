using System.Reflection;
using Microsoft.AspNetCore.Authorization;
using server.Dto.Posts;

namespace server.Tests;

public class AuthorizationGuardrailsTests
{
    [Fact]
    public void Hubs_RequireAuthorization()
    {
        Assert.NotNull(typeof(ChatHub).GetCustomAttribute<AuthorizeAttribute>());
        Assert.NotNull(typeof(NotificationHub).GetCustomAttribute<AuthorizeAttribute>());
    }

    [Fact]
    public void AdminController_RequiresElderOwlRole()
    {
        var attr = typeof(AdminController).GetCustomAttribute<AuthorizeAttribute>();
        Assert.NotNull(attr);
        Assert.Equal("ElderOwl", attr.Roles);
    }

    [Theory]
    [InlineData(typeof(ChannelsController))]
    [InlineData(typeof(MessagesController))]
    [InlineData(typeof(NotificationsController))]
    [InlineData(typeof(FriendshipController))]
    public void ProtectedControllers_RequireAuthorization(Type controllerType)
    {
        Assert.NotNull(controllerType.GetCustomAttribute<AuthorizeAttribute>());
    }

    [Theory]
    [InlineData(typeof(UserDto))]
    [InlineData(typeof(CurrentUserDto))]
    [InlineData(typeof(AuthorDto))]
    [InlineData(typeof(PostDto))]
    public void PublicDtos_NeverExposePasswordHash(Type dtoType)
    {
        Assert.Null(dtoType.GetProperty("PasswordHash", BindingFlags.Public | BindingFlags.Instance | BindingFlags.IgnoreCase));
    }
}
