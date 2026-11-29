import { expect, test } from "@playwright/test";

test("the member app launches in the selected language and asks for login", async ({
  page,
  request,
}) => {
  const publicPage = await request.get("/ca");
  expect(await publicPage.text()).not.toContain('rel="manifest"');

  for (const locale of ["ca", "es", "en"]) {
    const url = `/${locale}/portal.webmanifest`;
    const response = await request.get(url);
    expect(response.ok()).toBe(true);
    expect(response.headers()["content-type"]).toContain("application/manifest+json");

    const manifest = await response.json();
    expect(manifest).toMatchObject({
      id: "/socis",
      lang: locale,
      display: "standalone",
      start_url: `/${locale}/socis`,
    });

    await page.goto(manifest.start_url);
    await expect(page).toHaveURL(new RegExp(`/${locale}/acces$`));
    await expect(page.locator('head link[rel="manifest"]')).toHaveAttribute("href", url);
  }

  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await page.context().setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "You’re offline" })).toBeVisible();
});

test("visitors cannot register devices or send test notifications", async ({ request, baseURL }) => {
  const headers = { Origin: new URL(baseURL!).origin };
  const subscription = await request.post("/api/push/subscriptions", {
    headers, data: { action: "enable" },
  });
  const testSend = await request.post("/api/admin/push-test", {
    headers, data: { email: "player@example.com" },
  });

  for (const response of [subscription, testSend]) {
    expect(response.status()).toBe(403);
    expect(await response.json()).toEqual({ error: "forbidden" });
  }
});
