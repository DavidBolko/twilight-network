import { expect, test } from "@playwright/test";
import { setupMockApi } from "./fixtures/mockApi";

test.describe("Settings, notifications, and admin dashboard", () => {
  test("user settings update profile and validate password", async ({ page }) => {
    await setupMockApi(page, { loggedInAs: "elder" });
    await page.goto("/settings");

    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
    await page.getByLabel("Bio").fill("Updated bio text.");
    await page.getByRole("button", { name: "Save Changes" }).click();
    await expect(page.getByText("Profile updated")).toBeVisible();

    await page.getByLabel("Current Password").fill("admin123");
    await page.getByLabel("New Password", { exact: true }).fill("short");
    await page.getByLabel("Confirm New Password").fill("short");
    await page.getByRole("button", { name: "Update Password" }).click();
    await expect(page.getByRole("alert")).toContainText("at least 8 characters");
  });

  test("notifications popover opens and notifications page filters and accepts request", async ({ page }) => {
    await setupMockApi(page, { loggedInAs: "elder" });
    await page.goto("/");

    const bell = page.locator(".topbar").getByRole("button", { name: /Notifications/i });
    await bell.click();
    await expect(page.getByRole("dialog", { name: "Notifications" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Notifications" })).not.toBeVisible();

    await page.goto("/notifications");
    await expect(page.getByRole("heading", { name: "Notifications" })).toBeVisible();
    await page.getByRole("button", { name: "Accept" }).click();
    await expect(page.getByText("You are now friends.")).toBeVisible();
  });

  test("admin dashboard displays stats, manages users and categories", async ({ page }) => {
    await setupMockApi(page, { loggedInAs: "elder" });
    await page.goto("/admin");

    await expect(page.getByRole("heading", { name: "Admin Dashboard" })).toBeVisible();
    await expect(page.locator(".admin-stats")).toContainText("3");

    await page.getByRole("tab", { name: "Users" }).click();
    await expect(page.getByText("David Kováč")).toBeVisible();

    await page.getByRole("tab", { name: "Categories" }).click();
    await page.getByRole("textbox", { name: "New category name" }).fill("Music");
    await page.getByRole("button", { name: "Add" }).click();
    await expect(page.getByText("Category created")).toBeVisible();
    await expect(page.locator("#main-content").getByText("Music")).toBeVisible();
  });
});
