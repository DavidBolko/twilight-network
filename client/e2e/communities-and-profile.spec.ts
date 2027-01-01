import { expect, test } from "@playwright/test";
import { setupMockApi } from "./fixtures/mockApi";

test.describe("Communities and user profile", () => {
  test("community page shows members modal and settings allow editing", async ({ page }) => {
    const ids = await setupMockApi(page, { loggedInAs: "elder" });
    await page.goto(`/communities/${ids.COMM_LOUNGE_ID}?posts=hot&time=all`);

    await expect(page.getByRole("heading", { name: "Twilight Lounge" })).toBeVisible();
    await page.getByRole("button", { name: /Members/i }).click();
    await expect(page.getByRole("dialog", { name: "Community Members" })).toBeVisible();
    await page.keyboard.press("Escape");

    await page.getByRole("link", { name: "Community Settings" }).click();
    await expect(page.getByRole("heading", { name: "Community Settings" })).toBeVisible();
    await page.getByLabel("Name").fill("Twilight Hall");
    await page.getByRole("button", { name: "Save Changes" }).click();
    await expect(page.getByText("Community updated")).toBeVisible();
  });

  test("user profile tabs, follow, and friend request workflow", async ({ page }) => {
    const ids = await setupMockApi(page, { loggedInAs: "elder" });
    await page.goto(`/user/${ids.MAYA_ID}?tab=Posts`);

    await expect(page.getByRole("heading", { name: "Maya Chen" })).toBeVisible();
    await page.getByRole("button", { name: "Follow" }).click();
    await expect(page.getByRole("button", { name: "Following" })).toBeVisible();

    await page.getByRole("button", { name: "Add friend" }).click();
    await expect(page.getByRole("button", { name: "Pending" })).toBeVisible();

    await page.getByRole("tab", { name: "Communities" }).click();
    await expect(page.getByRole("tab", { name: "Communities" })).toHaveAttribute("aria-selected", "true");
  });
});
