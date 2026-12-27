import { expect, test } from "@playwright/test";
import {
  claimsOf,
  clientSecrets,
  AUTH,
  DRIVE_SITE,
  keycloak,
  nav,
  ORIGIN,
  SESSION,
  sessionCookie,
  signIn,
  storedSession,
  storedTokens,
  title,
} from "./helpers.ts";

const siteHosts = [DRIVE_SITE, DRIVE_SITE.replace("drive", "task")];

test("AUTH-17 a separate site needs no second password", async ({ page, context }) => {
  await signIn(page, "alice");
  for (const [origin, module] of [
    [siteHosts[0]!, "雲端硬碟"],
    [siteHosts[1]!, "任務"],
  ] as const) {
    const passwordPages: string[] = [];
    const watch = (response: { url(): string; status(): number }) => {
      if (response.url().startsWith(AUTH) && response.status() === 200) {
        passwordPages.push(new URL(response.url()).pathname);
      }
    };
    page.on("response", watch);
    await page.goto(origin);
    await page.getByRole("button", { name: "登入" }).click();
    await expect(page.getByRole("button", { name: "登出" })).toBeVisible();
    page.off("response", watch);
    expect(passwordPages).toEqual([]);
    await nav(page, module).click();
    await expect(title(page, module)).toBeVisible();
    await expect(nav(page, "聊天")).toBeHidden();
    expect((await sessionCookie(context, origin)).value).not.toBe(
      (await sessionCookie(context)).value,
    );
  }
  const { value } = await sessionCookie(context, DRIVE_SITE);
  expect(claimsOf(storedSession(value, "drive-web")!.AccessToken!).azp).toBe("drive-web");
  expect((await page.request.get(`${ORIGIN}/api/me`)).status()).toBe(200);
});

test("AUTH-18 sites have separate sessions and rights", async ({ page, context, request }) => {
  await signIn(page, "alice");
  await page.goto(DRIVE_SITE);
  await page.getByRole("button", { name: "登入" }).click();
  await expect(page.getByRole("button", { name: "登出" })).toBeVisible();
  const workspace = (await sessionCookie(context)).value;
  const drive = (await sessionCookie(context, DRIVE_SITE)).value;
  const me = async (origin: string, value: string) =>
    (
      await request.get(`${origin}/api/me`, { headers: { Cookie: `${SESSION}=${value}` } })
    ).status();
  expect(await me(ORIGIN, workspace)).toBe(200);
  expect(await me(DRIVE_SITE, drive)).toBe(200);
  expect(await me(DRIVE_SITE, workspace)).toBe(401);
  expect(await me(ORIGIN, drive)).toBe(401);

  expect((await page.request.get(`${DRIVE_SITE}/api/drive/files`)).status()).toBe(200);
  expect(Object.keys(storedTokens(drive, "drive-web"))).toEqual(["drive.read"]);
  expect((await page.request.get(`${DRIVE_SITE}/api/task/tasks`)).status()).toBe(404);
  const answer = await request.post(`${AUTH}/realms/workspace/protocol/openid-connect/token`, {
    headers: {
      Authorization: `Basic ${Buffer.from(`drive-web:${clientSecrets["drive-web"]}`).toString("base64")}`,
    },
    form: {
      grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
      subject_token: storedSession(drive, "drive-web")!.AccessToken!,
      subject_token_type: "urn:ietf:params:oauth:token-type:access_token",
      audience: "task-api",
      scope: "task.read",
    },
  });
  expect(answer.status()).toBe(400);
});

test.describe("with access tokens of 45 seconds", () => {
  test.beforeAll(() => void keycloak("update realms/workspace -s accessTokenLifespan=45"));
  test.afterAll(() => void keycloak("update realms/workspace -s accessTokenLifespan=300"));

  test("AUTH-19 signing out of one site ends the others within the token lifetime", async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    await signIn(page, "alice");
    await page.goto(DRIVE_SITE);
    await page.getByRole("button", { name: "登入" }).click();
    await expect(page.getByRole("button", { name: "登出" })).toBeVisible();
    const drive = (await sessionCookie(context, DRIVE_SITE)).value;
    await page.getByRole("button", { name: "登出" }).click();
    const confirm = page.locator("#kc-logout");
    await expect(confirm.or(page.getByRole("button", { name: "登入" }))).toBeVisible();
    if (await confirm.isVisible()) await confirm.click();
    await expect(page).toHaveURL(`${DRIVE_SITE}/`);
    const signedOut = Date.now();
    expect(storedSession(drive, "drive-web")).toBeNull();

    // The other site is not told. Its next refresh finds that the Keycloak session is gone.
    const status = async () => (await page.request.get(`${ORIGIN}/api/drive/files`)).status();
    await expect.poll(status, { timeout: 46_000, intervals: [500] }).toBe(401);
    const seconds = (Date.now() - signedOut) / 1000;
    test.info().annotations.push({ type: "other site ended after", description: `${seconds} s` });
    console.log(`The Workspace session ended ${seconds} s after sign-out at the Drive site.`);
    await page.goto(ORIGIN);
    await page.getByRole("button", { name: "登入" }).click();
    await expect(page.locator("#password")).toBeVisible();
  });
});
