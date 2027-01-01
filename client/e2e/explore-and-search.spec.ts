import { expect, test } from "@playwright/test";
import { setupMockApi } from "./fixtures/mockApi";

test.describe("Explore and global search", () => {
  test("explore switches tabs and filters results", async ({ page }) => {
    await setupMockApi(page, { loggedInAs: "elder" });
    await page.goto("/explore?tab=Posts");

    await expect(page.getByRole("heading", { name: "Explore" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Posts" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText("Pure OOCSS Architecture Notes")).toBeVisible();

    const main = page.locator("#main-content");
    await page.getByRole("tab", { name: "Communities" }).click();
    await expect(main.getByText("Twilight Lounge")).toBeVisible();
    await expect(main.getByText("Code & Systems")).toBeVisible();

    await page.getByRole("tab", { name: "Users" }).click();
    await expect(main.getByText("Maya Chen")).toBeVisible();

    await page.getByRole("textbox", { name: "Search..." }).fill("Maya");
    await expect(main.getByText("Maya Chen")).toBeVisible();
    await expect(main.getByText("David Kováč")).not.toBeVisible();
  });

  test("desktop global search opens with Ctrl+K and navigates to explore", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name.includes("mobile"), "GlobalSearch input is hidden on mobile");
    await setupMockApi(page, { loggedInAs: "elder" });
    await page.goto("/");

    const search = page.getByRole("textbox", { name: "Search Twilight" });
    await expect(search).toBeVisible();
    await page.keyboard.press("Control+k");
    await expect(search).toBeFocused();
    await search.fill("Twilight");

    await expect(page.getByRole("listbox")).toBeVisible();
    await search.press("Escape");
    await expect(page.getByRole("listbox")).not.toBeVisible();

    await search.focus();
    await search.press("Enter");
    await expect(page).toHaveURL(/\/explore/);
  });
});
