using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace server.Migrations;

/// <inheritdoc />
public partial class _20261231144757_AddLocalCookieAuthAndIndexes : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "IX_Posts_AuthorId",
            table: "Posts");

        migrationBuilder.DropIndex(
            name: "IX_Posts_CommunityId",
            table: "Posts");

        migrationBuilder.DropIndex(
            name: "IX_Messages_ChannelId",
            table: "Messages");

        migrationBuilder.DropIndex(
            name: "IX_Friendships_RequesterId",
            table: "Friendships");

        migrationBuilder.DropIndex(
            name: "IX_Comments_PostId",
            table: "Comments");

        migrationBuilder.AddColumn<DateTime>(
            name: "CreatedAt",
            table: "Users",
            type: "timestamp with time zone",
            nullable: false,
            defaultValue: new DateTime(1, 1, 1, 0, 0, 0, 0, DateTimeKind.Unspecified));

        migrationBuilder.AddColumn<bool>(
            name: "IsElderOwl",
            table: "Users",
            type: "boolean",
            nullable: false,
            defaultValue: false);

        migrationBuilder.AddColumn<string>(
            name: "PasswordHash",
            table: "Users",
            type: "text",
            nullable: false,
            defaultValue: "");

        migrationBuilder.CreateIndex(
            name: "IX_Users_Email",
            table: "Users",
            column: "Email",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_Posts_AuthorId_CreatedAt",
            table: "Posts",
            columns: new[] { "AuthorId", "CreatedAt" });

        migrationBuilder.CreateIndex(
            name: "IX_Posts_CommunityId_CreatedAt",
            table: "Posts",
            columns: new[] { "CommunityId", "CreatedAt" });

        migrationBuilder.CreateIndex(
            name: "IX_Posts_CreatedAt",
            table: "Posts",
            column: "CreatedAt");

        migrationBuilder.CreateIndex(
            name: "IX_Notifications_UserId_CreatedAt",
            table: "Notifications",
            columns: new[] { "UserId", "CreatedAt" });

        migrationBuilder.CreateIndex(
            name: "IX_Notifications_UserId_IsRead",
            table: "Notifications",
            columns: new[] { "UserId", "IsRead" });

        migrationBuilder.CreateIndex(
            name: "IX_Messages_ChannelId_CreatedAt",
            table: "Messages",
            columns: new[] { "ChannelId", "CreatedAt" });

        migrationBuilder.CreateIndex(
            name: "IX_Channels_LastMessageAt",
            table: "Channels",
            column: "LastMessageAt");

        migrationBuilder.CreateIndex(
            name: "IX_Friendships_RequesterId_AddresseeId",
            table: "Friendships",
            columns: new[] { "RequesterId", "AddresseeId" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_Comments_PostId_CreatedAt",
            table: "Comments",
            columns: new[] { "PostId", "CreatedAt" });
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "IX_Users_Email",
            table: "Users");

        migrationBuilder.DropIndex(
            name: "IX_Posts_AuthorId_CreatedAt",
            table: "Posts");

        migrationBuilder.DropIndex(
            name: "IX_Posts_CommunityId_CreatedAt",
            table: "Posts");

        migrationBuilder.DropIndex(
            name: "IX_Posts_CreatedAt",
            table: "Posts");

        migrationBuilder.DropIndex(
            name: "IX_Notifications_UserId_CreatedAt",
            table: "Notifications");

        migrationBuilder.DropIndex(
            name: "IX_Notifications_UserId_IsRead",
            table: "Notifications");

        migrationBuilder.DropIndex(
            name: "IX_Messages_ChannelId_CreatedAt",
            table: "Messages");

        migrationBuilder.DropIndex(
            name: "IX_Channels_LastMessageAt",
            table: "Channels");

        migrationBuilder.DropIndex(
            name: "IX_Friendships_RequesterId_AddresseeId",
            table: "Friendships");

        migrationBuilder.DropIndex(
            name: "IX_Comments_PostId_CreatedAt",
            table: "Comments");

        migrationBuilder.DropColumn(
            name: "CreatedAt",
            table: "Users");

        migrationBuilder.DropColumn(
            name: "IsElderOwl",
            table: "Users");

        migrationBuilder.DropColumn(
            name: "PasswordHash",
            table: "Users");

        migrationBuilder.CreateIndex(
            name: "IX_Posts_AuthorId",
            table: "Posts",
            column: "AuthorId");

        migrationBuilder.CreateIndex(
            name: "IX_Posts_CommunityId",
            table: "Posts",
            column: "CommunityId");

        migrationBuilder.CreateIndex(
            name: "IX_Messages_ChannelId",
            table: "Messages",
            column: "ChannelId");

        migrationBuilder.CreateIndex(
            name: "IX_Friendships_RequesterId",
            table: "Friendships",
            column: "RequesterId");

        migrationBuilder.CreateIndex(
            name: "IX_Comments_PostId",
            table: "Comments",
            column: "PostId");
    }
}
