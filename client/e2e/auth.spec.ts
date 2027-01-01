import { expect, test } from "@playwright/test";
import { setupMockApi } from "./fixtures/mockApi";

test.describe("Authentication flows", () => {
  test("guest sees Sign In prompt and can log in as ElderOwl", async ({ page }) => {
    await setupMockApi(page, { loggedInAs: null });
    await page.goto("/");

    await expect(page.getByText("Sign in to share a thought or image.")).toBeVisible();
    await page.locator(".topbar").getByRole("link", { name: "Sign In" }).click();

    await expect(page).toHaveURL(/\/auth\/login/);
    await page.getByLabel("Email").fill("elder@admin.com");
    await page.getByLabel("Password").fill("wrongpass");
    await page.getByRole("button", { name: "Sign In" }).click();
    await expect(page.getByRole("alert")).toContainText("Invalid email or password.");

    await page.getByLabel("Password").fill("admin123");
    await page.getByRole("button", { name: "Sign In" }).click();

    await expect(page).toHaveURL(/http:\/\/localhost:5179\/(\?.*)?$/);
    await expect(page.locator(".topbar").getByRole("link", { name: "Admin dashboard" })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Post content" })).toBeVisible();
  });

  test("register validates password mismatch and creates account", async ({ page }) => {
    await setupMockApi(page, { loggedInAs: null });
    await page.goto("/auth/register");

    await page.getByLabel("First Name").fill("Nova");
    await page.getByLabel("Last Name").fill("Star");
    await page.getByLabel("Email").fill("nova@twilight.local");
    await page.getByLabel("Password", { exact: true }).fill("password123");
    await page.getByLabel("Confirm Password").fill("different123");
    await page.getByRole("button", { name: "Create Account" }).click();

    await expect(page.getByRole("alert").first()).toBeVisible();

    await page.getByLabel("Confirm Password").fill("password123");
    await page.getByRole("button", { name: "Create Account" }).click();

    await expect(page).toHaveURL(/http:\/\/localhost:5179\/(\?.*)?$/);
    await expect(page.getByText("Account created")).toBeVisible();
  });

  test("logout clears session back to guest state", async ({ page }) => {
    await setupMockApi(page, { loggedInAs: "elder" });
    await page.goto("/");

    await page.locator(".topbar").getByRole("link", { name: "Logout" }).click();
    await expect(page.getByText("Sign in to share a thought or image.")).toBeVisible();
  });
});
