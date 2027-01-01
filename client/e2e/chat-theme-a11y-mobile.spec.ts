import { expect, test } from "@playwright/test";
import { setupMockApi } from "./fixtures/mockApi";

test.describe("Chat, theme toggle, responsive chrome, and accessibility", () => {
  test("chat opens, displays messages, and sends a new message", async ({ page }, testInfo) => {
    await setupMockApi(page, { loggedInAs: "elder" });
    await page.goto("/");

    const isMobile = testInfo.project.name.includes("mobile");
    if (isMobile) {
      await page.locator(".dock-nav").getByRole("button", { name: /Messages/i }).click();
    } else {
      await page.locator(".chat-launcher").getByRole("button").click();
    }

    await expect(page.locator(".chat-window")).toBeVisible();
    await page.locator(".channel-item").first().click();
    const thread = page.locator(".chat-thread");
    await expect(thread.getByText("Hey! Ready for testing chat.")).toBeVisible();

    const composer = page.locator(".chat-composer textarea");
    await composer.fill("Hello from Playwright!");
    await page.locator(".chat-composer__send").click();
    await expect(thread.getByText("Hello from Playwright!")).toBeVisible();
  });

  test("theme toggle switches dark and light modes and skip link works", async ({ page }) => {
    await setupMockApi(page, { loggedInAs: "elder" });
    await page.goto("/");

    await expect(page.locator(".topbar")).toBeVisible();
    await page.keyboard.press("Tab");
    const skipLink = page.getByRole("link", { name: "Skip to main content" });
    await expect(skipLink).toBeFocused();

    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.getByRole("button", { name: "Switch to light mode" }).click();
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await page.getByRole("button", { name: "Switch to dark mode" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
  });

  test("mobile shows Dock instead of Sidebar", async ({ page }, testInfo) => {
    await setupMockApi(page, { loggedInAs: "elder" });
    await page.goto("/");

    if (testInfo.project.name.includes("mobile")) {
      await expect(page.locator(".dock-nav")).toBeVisible();
      await expect(page.locator(".sidebar")).toBeHidden();
    } else {
      await expect(page.locator(".sidebar")).toBeVisible();
      await expect(page.locator(".dock-nav")).toBeHidden();
    }
  });
});
