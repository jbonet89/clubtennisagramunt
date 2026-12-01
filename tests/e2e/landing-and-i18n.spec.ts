import { expect, test } from "@playwright/test";

test("el català és el predeterminat, també amb navegador anglès", async ({
  page,
}) => {
  await page.setExtraHTTPHeaders({ "Accept-Language": "en-US,en;q=0.9" });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "ca");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "El tennis",
  );
  await page.locator(".language-picker summary").press("Enter");
  await expect(
    page.getByRole("link", { name: "Català", exact: true }),
  ).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".language-picker li img")).toHaveCount(3);
  await page.keyboard.press("Escape");
  await expect(page.locator(".language-picker")).not.toHaveAttribute("open", "");
});

test("canvi complet CA → ES → EN → CA", async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto("/");
  await page.locator(".language-picker summary").click();
  await page.getByRole("link", { name: "Castellano", exact: true }).click();
  await expect(page).toHaveURL(/\/es$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "El tenis",
  );
  await expect(page).toHaveTitle(/El tenis nos une/);
  await page.locator(".language-picker summary").click();
  await page.getByRole("link", { name: "English", exact: true }).click();
  await expect(page).toHaveURL(/\/en$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Tennis brings",
  );
  await expect(
    page.getByRole("heading", { name: "There's a place for you." }),
  ).toBeVisible();
  await page.locator(".language-picker summary").click();
  await page.getByRole("link", { name: "Català", exact: true }).click();
  await expect(page).toHaveURL(/\/ca$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "ca");
});

for (const [path, locale, title] of [
  ["/", "ca", "El tennis"],
  ["/es", "es", "El tenis"],
  ["/en", "en", "Tennis brings"],
]) {
  test(`metadades i contingut directe ${locale}`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveTitle(new RegExp(title));
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      `https://clubtennisagramunt.vercel.app${path === "/" ? "/ca" : path}`,
    );
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      "content",
      /Club Tennis Agramunt/,
    );
    await expect(
      page.locator('link[rel="alternate"][hreflang="en"]'),
    ).toHaveAttribute("href", "https://clubtennisagramunt.vercel.app/en");
  });
}

test("el selector canvia Quick i terra batuda amb teclat", async ({ page }) => {
  await page.goto("/");
  const clay = page.getByRole("button", { name: "Terra batuda", exact: true });
  const quick = page.getByRole("button", {
    name: "Pista ràpida de paviment porós",
    exact: true,
  });
  await expect(clay).toHaveAttribute("aria-pressed", "true");
  await quick.focus();
  await page.keyboard.press("Space");
  await expect(quick).toHaveAttribute("aria-pressed", "true");
  await expect(clay).toHaveAttribute("aria-pressed", "false");
  await expect(
    page.getByRole("heading", { name: "Deixa que el joc agafi ritme." }),
  ).toBeVisible();
  await expect(
    page.locator(".explorer-visual .court-photo-quick img"),
  ).toBeVisible();
  await clay.click();
  await expect(
    page.locator(".explorer-visual .court-photo-clay img"),
  ).toBeVisible();
});

test("navegació, reserves i esdeveniments", async ({
  page,
}, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  if (testInfo.project.name === "mobile") {
    const menu = page.getByRole("button", { name: "Obre el menú" });
    await menu.click();
    await expect(
      page.getByRole("button", { name: "Tanca el menú" }),
    ).toHaveAttribute("aria-expanded", "true");
    const nav = page.locator("#mobile-menu");
    await expect(nav.getByRole("link", { name: "Esdeveniments" })).toHaveAttribute("href", "#events");
    await expect(nav.getByRole("link", { name: "Tarifes", exact: true })).toHaveAttribute("href", "#tarifes");
    await page
      .locator("#mobile-menu")
      .getByRole("link", { name: "Les pistes" })
      .click();
    await expect(page.locator("#mobile-menu")).toHaveCount(0);
  } else {
    const nav = page.locator(".desktop-nav");
    await expect(nav.getByRole("link", { name: "Esdeveniments" })).toHaveAttribute("href", "#events");
    await expect(nav.getByRole("link", { name: "Tarifes", exact: true })).toHaveAttribute("href", "#tarifes");
    await page
      .locator(".desktop-nav")
      .getByRole("link", { name: "Les pistes" })
      .click();
  }
  await expect(page).toHaveURL(/#courts$/);
  await expect(page.locator(".booking-notice")).toContainText("socis actius");
  await expect(page.getByRole("link", { name: "Reserva pista com a no soci" })).toHaveCount(0);
  const booking = page.getByRole("link", { name: "Reserva pista", exact: true });
  await expect(booking).toHaveCount(2);
  await expect(booking.first()).toHaveAttribute("href", "/ca/socis");
  await expect(booking.last()).toHaveAttribute("href", "/ca/socis");
  expect(await booking.first().getAttribute("class")).toEqual(await booking.last().getAttribute("class"));
  const actions = page.locator(".header-actions");
  await expect(actions.getByRole("link", { name: "Àrea de socis" })).toBeVisible();
  await expect(actions.getByRole("link", { name: "Fes-te soci" })).toHaveAttribute("href", "/ca/acces?mode=signup");
  await expect(page.getByRole("heading", { name: "Propers esdeveniments" })).toBeVisible();
  const location = page.getByRole("region", { name: "Instal·lacions del Club Tennis Agramunt" });
  await expect(location.locator('iframe[title="Mapa del Club Tennis Agramunt"]')).toHaveAttribute("src", /google\.com\/maps\?q=41\.78356%2C1\.10351&.*output=embed/);
  await expect(location.getByRole("link", { name: "Google Maps" })).toHaveAttribute("href", /\/maps\/dir\/\?api=1&destination=41\.78356%2C1\.10351/);
  await expect(location.getByText("Carretera de Cervera, 10 · Agramunt")).toBeVisible();
  await expect(page.locator(".archive-note")).toHaveCount(0);
  await expect(page.locator('meta[name="viewport"]')).not.toHaveAttribute(
    "content",
    /user-scalable=no|maximum-scale=1/,
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.keyboard.press("Control+Home");
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.screenshot({
    path: `artifacts/hero-${testInfo.project.name}.png`,
  });
  await page.screenshot({
    path: `artifacts/landing-${testInfo.project.name}.png`,
    fullPage: true,
  });
  expect(errors).toEqual([]);
});

test("respecta el moviment reduït i el contingut continua accessible", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.locator("#history").scrollIntoViewIfNeeded();
  await expect(
    page.getByRole("heading", { name: "El primer servei" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => getComputedStyle(document.documentElement).scrollBehavior,
    ),
  ).toBe("auto");
  await expect(page.locator(".court-photo img").first()).toHaveCSS(
    "transform",
    "none",
  );
});

test("sitemap, robots i rutes desconegudes", async ({ request }) => {
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  expect(await sitemap.text()).toContain(
    "https://clubtennisagramunt.vercel.app/es",
  );
  const robots = await request.get("/robots.txt");
  expect(robots.status()).toBe(200);
  expect(await robots.text()).toContain("Sitemap:");
  expect((await request.get("/fr/inexistent")).status()).toBe(404);
});

test("la portada mòbil mostra les dues accions sense cap capa al davant", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/ca");
  const hero = page.getByRole("region", { name: /El tennis ens uneix/ });
  await expect(hero.getByText("Tennis a Agramunt, en terra batuda i en pista ràpida.")).toBeInViewport();
  for (const name of ["Reserva pista", "Fes-te soci"]) {
    const link = hero.getByRole("link", { name, exact: true });
    await expect(link).toBeInViewport();
    await link.click({ trial: true });
  }
  await expect(page.getByRole("link", { name: "Consulta el web històric" })).toHaveCount(0);
  const signup = hero.getByRole("link", { name: "Fes-te soci", exact: true });
  await expect(signup).toHaveAttribute("href", "#tarifes");
  await signup.click();
  await expect(page).toHaveURL(/#tarifes$/);
  const membership = page.getByRole("region", { name: /Hi ha lloc per a tu/ });
  const rates = membership.getByRole("region", { name: "Tarifes de soci" });
  await expect(signup).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(rates.getByRole("heading", { name: "Kids", exact: true })).toBeVisible();
  await expect(rates.getByRole("heading", { name: "Soci simpatitzant" })).toBeHidden();
  await rates.getByText("Altres tarifes especials", { exact: true }).click();
  await expect(rates.getByRole("heading", { name: "Soci simpatitzant" })).toBeVisible();
  await expect(rates.getByRole("heading", { name: "Amic del CTA" })).toBeVisible();
  await rates.getByRole("link", { name: /Tria la tarifa Kids/ }).click();
  await expect(page).toHaveURL(/\/ca\/acces\?mode=signup&tariff=kids$/, { timeout: 15_000 });
  await expect(page.getByText("Tarifa seleccionada · Kids")).toBeVisible();
});
