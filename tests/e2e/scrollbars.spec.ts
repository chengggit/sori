import { expect, test } from "./fixtures";

test("pointer movement reveals scrollable ancestors, fades when idle and still responds to scrolling", async ({
  page,
}) => {
  await page.goto("/#/home");
  await page.evaluate(() => {
    const outer = document.createElement("div");
    outer.id = "scroll-outer";
    outer.style.cssText =
      "position:fixed;left:300px;top:150px;width:300px;height:180px;overflow:auto;z-index:100;background:white";
    outer.innerHTML =
      '<div style="height:500px;padding:10px"><div id="scroll-inner" style="height:80px;overflow:auto"><div id="scroll-content" style="height:400px">Scrollable content</div></div><div id="not-scrollable">Plain content</div></div>';
    document.body.append(outer);
  });
  const inner = page.locator("#scroll-inner");
  const outer = page.locator("#scroll-outer");
  await inner.hover();
  await expect(inner).toHaveClass(/is-scrolling/);
  await expect
    .poll(() =>
      inner.evaluate((element) =>
        getComputedStyle(element).getPropertyValue("--sori-scrollbar-opacity").trim(),
      ),
    )
    .toBe("1");
  await expect(outer).toHaveClass(/is-scrolling/);
  await expect(page.locator("#scroll-content")).not.toHaveClass(/is-scrolling/);
  expect(await inner.evaluate((element) => element.scrollTop)).toBe(0);
  await expect(inner).not.toHaveClass(/is-scrolling/);
  await expect(outer).not.toHaveClass(/is-scrolling/);
  await expect
    .poll(() =>
      inner.evaluate((element) =>
        getComputedStyle(element).getPropertyValue("--sori-scrollbar-opacity").trim(),
      ),
    )
    .toBe("0");
  await inner.dispatchEvent("pointermove", { pointerType: "touch" });
  await page.waitForTimeout(100);
  await expect(inner).not.toHaveClass(/is-scrolling/);
  await inner.evaluate((element) => {
    element.scrollTop = 100;
  });
  await expect(inner).toHaveClass(/is-scrolling/);
  await expect(inner).not.toHaveClass(/is-scrolling/);
});
