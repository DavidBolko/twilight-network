import { expect, test } from "@playwright/test";
import { setupMockApi } from "./fixtures/mockApi";

test.describe("Feed, posts, and comments", () => {
  test("creates, likes, saves, edits (Space key safe), and deletes a post", async ({ page }) => {
    await setupMockApi(page, { loggedInAs: "elder" });
    await page.goto("/");

    await expect(page.getByText("Welcome to Twilight Network")).toBeVisible();

    // Sort tabs
    await page.getByRole("button", { name: "Sort by top" }).click();
    await expect(page.getByRole("combobox", { name: "Time range" })).toBeVisible();
    await page.getByRole("button", { name: "Sort by new" }).click();

    // Create post
    await page.getByRole("textbox", { name: "Post title (optional)" }).fill("Evening Note");
    await page.getByRole("textbox", { name: "Post content" }).fill("Quiet testing session tonight.");
    await page.getByRole("button", { name: "Publish post" }).click();

    await expect(page.getByText("Post published")).toBeVisible();
    const article = page.locator("article", { hasText: "Evening Note" });
    await expect(article).toBeVisible();

    // Like & save
    const likeBtn = article.getByRole("button", { name: "Like post" });
    await likeBtn.click();
    await expect(article.getByRole("button", { name: "Unlike post" })).toHaveAttribute("aria-pressed", "true");

    const saveBtn = article.getByRole("button", { name: "Save post" });
    await saveBtn.click();
    await expect(article.getByRole("button", { name: "Remove saved post" })).toHaveAttribute("aria-pressed", "true");

    // Edit post: verify pressing Space inside textarea does not navigate away
    await article.getByRole("button", { name: "Edit post" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit Post" });
    await expect(dialog).toBeVisible();
    const editText = dialog.getByLabel("Text");
    await editText.fill("Updated with spaces inside");
    await editText.press("Space");
    await expect(page).toHaveURL(/\/\?/);
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Updated with spaces inside")).toBeVisible();

    // Delete post
    await article.getByRole("button", { name: "Delete" }).click();
    const deleteDialog = page.getByRole("dialog", { name: "Confirm Delete" });
    await deleteDialog.getByRole("button", { name: "Remove" }).click();
    await expect(page.getByText("Evening Note")).not.toBeVisible();
  });

  test("post detail supports adding, editing, and deleting comments", async ({ page }) => {
    const ids = await setupMockApi(page, { loggedInAs: "elder" });
    await page.goto(`/post/${ids.POST_1_ID}`);

    await expect(page.getByText("Cozy dark theme!")).toBeVisible();
    await page.getByRole("textbox", { name: "Write a comment" }).fill("Awesome post!");
    await page.getByRole("button", { name: "Send comment" }).click();

    await expect(page.getByText("Awesome post!")).toBeVisible();
    const myComment = page.locator(".comment", { hasText: "Awesome post!" });
    await myComment.getByRole("button", { name: "Edit" }).click();
    const editor = page.locator(".comment__editor");
    await editor.getByRole("textbox", { name: "Edit comment" }).fill("Awesome edited comment!");
    await editor.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Awesome edited comment!")).toBeVisible();

    const editedComment = page.locator(".comment", { hasText: "Awesome edited comment!" });
    await editedComment.getByRole("button", { name: "Delete" }).click();
    await page.getByRole("dialog", { name: "Confirm Delete" }).getByRole("button", { name: "Remove" }).click();
    await expect(page.getByText("Awesome edited comment!")).not.toBeVisible();
  });
});
