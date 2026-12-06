import { expect, test } from "./fixtures";

test("Explore and Home surface bridge errors with Retry while Home retains link entry", async ({
  page,
}) => {
  await page.goto("/#/explore");
  await expect(page.getByTestId("page-title")).toHaveText("Explore");
  const search = page.getByRole("textbox", { name: "Search YouTube", exact: true });
  await expect(search).toBeEnabled();
  await search.fill("korean");
  await search.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Desktop bridge unavailable");
  await expect(page.getByRole("button", { name: "Retry", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Paste video link", exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page.getByRole("alert").first()).toContainText("Desktop bridge unavailable");
  await expect(page.getByRole("button", { name: "Retry", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Paste YouTube link" }).click();
  await expect(page.getByLabel("YouTube link")).toBeVisible();
});
