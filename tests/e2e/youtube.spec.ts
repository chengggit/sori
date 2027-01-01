import { expect, test } from "./fixtures";

test("Explore routes fall back to Home, which surfaces bridge errors with Retry and link entry", async ({
  page,
}) => {
  await page.goto("/#/explore");
  await expect(page.getByTestId("page-title")).toHaveText("Home");
  await expect(page.getByRole("alert").first()).toContainText("Desktop bridge unavailable");
  await expect(page.getByRole("button", { name: "Retry", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Paste YouTube link" }).click();
  await expect(page.getByLabel("YouTube link")).toBeVisible();
});
