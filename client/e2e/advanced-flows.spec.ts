import { expect, test } from "@playwright/test";
import { setupMockApi } from "./fixtures/mockApi";

// Minimal valid 1x1 transparent PNG
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

test.describe("Advanced flows", () => {
  test("image post upload renders gallery and opens lightbox", async ({ page }) => {
    await setupMockApi(page, { loggedInAs: "elder" });
    await page.goto("/");

    await page.getByRole("textbox", { name: "Post content" }).fill("Night photo test");
    await page.locator('.composer-shell input[type="file"]').setInputFiles({
      name: "tiny.png",
      mimeType: "image/png",
      buffer: TINY_PNG,
    });
    await expect(page.getByText("1/10")).toBeVisible();
    await page.getByRole("button", { name: "Publish post" }).click();

    await expect(page.getByText("Post published")).toBeVisible();
    const article = page.locator("article", { hasText: "Night photo test" });
    await article.locator(".gallery__trigger").click();
    await expect(page.getByRole("dialog", { name: "Image Viewer" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Image Viewer" })).not.toBeVisible();
  });

  test("desktop creates a new community via modal", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name.includes("mobile"), "Sidebar create button is desktop-only");
    await setupMockApi(page, { loggedInAs: "elder" });
    await page.goto("/");

    await page.locator(".sidebar").getByRole("button", { name: /Create community/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    await dialog.getByRole("textbox", { name: "Community title" }).fill("Night Coders");
    await dialog.getByRole("combobox", { name: "Community category" }).selectOption("2");
    await dialog.getByRole("textbox", { name: "Community description" }).fill("Late-night coding club");
    await dialog.getByRole("button", { name: "Create Community" }).click();

    await expect(page).toHaveURL(/\/communities\/10000000-0000-4000-8000-000000000003/);
    await expect(page.getByRole("heading", { name: "Night Coders" })).toBeVisible();
  });

  test("block and unblock user on profile", async ({ page }) => {
    const ids = await setupMockApi(page, { loggedInAs: "elder" });
    await page.goto(`/user/${ids.MAYA_ID}?tab=Posts`);

    await page.getByRole("button", { name: "Block Maya Chen" }).click();
    await expect(page.getByRole("button", { name: "Unblock" })).toBeVisible();

    await page.getByRole("button", { name: "Unblock" }).click();
    await expect(page.getByRole("button", { name: "Follow" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Add friend" })).toBeVisible();
  });

  test("delete account validates password and redirects to guest state", async ({ page }) => {
    await setupMockApi(page, { loggedInAs: "elder" });
    await page.goto("/settings");

    await page.getByRole("button", { name: "Delete Account" }).click();
    const dialog = page.getByRole("dialog", { name: "Delete Account" });
    await expect(dialog).toBeVisible();

    await dialog.getByLabel("Password").fill("wrong");
    await dialog.getByRole("button", { name: "Delete Account" }).click();
    await expect(dialog.getByRole("alert")).toContainText("Incorrect password.");

    await dialog.getByLabel("Password").fill("admin123");
    await dialog.getByRole("button", { name: "Delete Account" }).click();
    await expect(page.getByText("Sign in to share a thought or image.")).toBeVisible();
  });

  test("error and 404 routes render friendly fallbacks", async ({ page }) => {
    await setupMockApi(page, { loggedInAs: "elder" });

    await page.goto("/post/00000000-0000-4000-8000-999999999999");
    await expect(page.getByRole("heading", { name: /Something went wrong|Not found/i })).toBeVisible();
    await expect(page.getByRole("link", { name: "Back to Home" })).toBeVisible();

    await page.goto("/this-route-does-not-exist");
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  });
});
