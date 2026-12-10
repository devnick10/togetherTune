import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "password123";
const TRACK = {
  deep: "Deep tone (220 Hz)",
  middle: "Middle tone (440 Hz)",
  bright: "Bright tone (660 Hz)",
} as const;
const TRACK_ID = {
  bright: "sample-tone-660",
} as const;

const SUPABASE_URL = process.env.E2E_SUPABASE_URL ?? "http://127.0.0.1:54321";
const SUPABASE_KEY =
  process.env.E2E_SUPABASE_PUBLISHABLE_KEY ?? "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function uniqueEmail(prefix: string): string {
  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}.${run}@example.com`;
}

async function register(page: Page, name: string, email: string): Promise<void> {
  await page.goto("/register");
  await page.getByLabel("Display name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: `Welcome, ${name}` })).toBeVisible();
}

async function registerUser(page: Page, name: string, prefix: string): Promise<void> {
  await register(page, name, uniqueEmail(prefix));
}

async function getUsername(page: Page): Promise<string> {
  return page.evaluate(
    async ({ url, key }) => {
      const storageKey = Object.keys(window.localStorage).find((entry) =>
        entry.includes("-auth-token"),
      );
      if (!storageKey) {
        throw new Error("No Supabase session in localStorage");
      }
      const parsed = JSON.parse(window.localStorage.getItem(storageKey) ?? "null") as {
        access_token?: string;
        user?: { id?: string };
        currentSession?: { access_token?: string; user?: { id?: string } };
      } | null;
      const session = parsed?.currentSession ?? parsed;
      const token = session?.access_token;
      const userId = session?.user?.id;
      if (!token || !userId) {
        throw new Error("Supabase session is missing a token or user id");
      }

      const response = await fetch(`${url}/rest/v1/profiles?id=eq.${userId}&select=username`, {
        headers: { apikey: key, Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        throw new Error(`Profile lookup failed with ${response.status}`);
      }
      const rows = (await response.json()) as Array<{ username: string }>;
      const username = rows[0]?.username;
      if (!username) {
        throw new Error("Profile lookup returned no username");
      }
      return username;
    },
    { url: SUPABASE_URL, key: SUPABASE_KEY },
  );
}

test("auth: register, view settings, sign out, and sign back in", async ({ page }) => {
  const email = uniqueEmail("auth");

  await register(page, "Avery", email);

  await page.goto("/settings");
  await expect(page.getByText("Avery", { exact: true })).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);

  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Welcome, Avery" })).toBeVisible();

  // The skip link is the first keyboard stop and moves focus into main content.
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    (document.activeElement as HTMLElement | null)?.blur();
  });
  await page.keyboard.press("Tab");
  const skipLink = page.getByRole("link", { name: "Skip to content" });
  await expect(skipLink).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main-content")).toBeFocused();
});

test("two-user journey: room, presence, playback, queue, reconnect, mobile, isolation", async ({
  browser,
}) => {
  const userA = { name: "Alice", email: uniqueEmail("alice") };
  const userB = { name: "Bob", email: uniqueEmail("bob") };
  const userC = { name: "Cara", email: uniqueEmail("cara") };
  const roomName = "E2E Listening Room";

  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const contextC = await browser.newContext();
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();
  const pageC = await contextC.newPage();

  // Artificial latency for B's playback writes. The authoritative revision still
  // converges for both clients, but B's command reaches the server late.
  await contextB.route("**/rest/v1/rpc/update_room_playback", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    await route.continue();
  });

  try {
    await register(pageA, userA.name, userA.email);
    await register(pageB, userB.name, userB.email);
    await register(pageC, userC.name, userC.email);

    // A creates a room.
    await pageA.getByLabel("Room name").fill(roomName);
    await pageA.getByRole("button", { name: "Create room" }).click();
    await expect(pageA).toHaveURL(/\/rooms\/[0-9a-f-]{36}$/);
    await expect(pageA.getByRole("heading", { name: roomName })).toBeVisible();
    const roomId = pageA.url().split("/").pop() ?? "";
    expect(roomId).toHaveLength(36);

    // A generates an invite, B redeems it.
    await pageA.getByRole("button", { name: "Generate invite code" }).click();
    const inviteLocator = pageA.getByLabel("Invite code");
    await expect(inviteLocator).toBeVisible();
    const inviteCode = (await inviteLocator.textContent())?.trim() ?? "";
    expect(inviteCode.length).toBeGreaterThanOrEqual(8);

    await pageB.getByLabel("Invite code").fill(inviteCode);
    await pageB.getByRole("button", { name: "Join room" }).click();
    await expect(pageB).toHaveURL(new RegExp(`/rooms/${roomId}$`));
    await expect(pageB.getByRole("heading", { name: roomName })).toBeVisible();

    // Membership and presence update live on both sides (no reload).
    await expect(pageA.getByText(userB.name, { exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(pageB.getByText(userA.name, { exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(pageA.getByText(/·\s*2 online/)).toBeVisible({ timeout: 20_000 });

    // Playback: A starts a sample track, B sees it playing.
    const idlePlayback = pageA.locator("section", {
      hasText: "No track playing. Choose a track to start.",
    });
    await idlePlayback
      .getByRole("button", { name: new RegExp(`${escapeRegExp(TRACK.deep)}\\s*2:00`) })
      .click();
    await expect(pageA.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
    await expect(pageB.getByRole("button", { name: "Pause", exact: true })).toBeVisible({
      timeout: 20_000,
    });
    await expect(pageA.getByText(/Experimental provider:/)).toHaveCount(0);

    // Drift is sampled on both clients and stays inside the healthy 1s target.
    for (const page of [pageA, pageB]) {
      const sync = page.getByRole("status", { name: /Playback sync/ });
      await expect(sync).toHaveText("In sync", { timeout: 10_000 });
      const drift = Number(await sync.getAttribute("data-drift-ms"));
      expect(Number.isFinite(drift)).toBe(true);
      expect(Math.abs(drift)).toBeLessThanOrEqual(1_000);
    }

    await pageA.waitForTimeout(1_200);
    const positionBeforePause = Number(await pageA.getByLabel("Playback position").inputValue());

    // B pauses over the artificial 400ms latency; A reflects the same frozen
    // position within the documented 2s tolerance.
    await pageB.getByRole("button", { name: "Pause", exact: true }).click();
    await expect(pageB.getByRole("button", { name: "Play", exact: true })).toBeVisible();
    await expect(pageA.getByRole("button", { name: "Play", exact: true })).toBeVisible({
      timeout: 20_000,
    });
    const positionAfterPause = Number(await pageA.getByLabel("Playback position").inputValue());
    expect(Math.abs(positionAfterPause - positionBeforePause)).toBeLessThanOrEqual(2_000);

    // B switches track; A follows the new track.
    await pageB.getByLabel("Switch track").selectOption(TRACK_ID.bright);
    await expect(pageA.getByLabel("Switch track")).toHaveValue(TRACK_ID.bright, {
      timeout: 20_000,
    });

    // Queue: append, play next, reorder, play now, remove, and author feedback.
    await pageA.getByRole("button", { name: `Add ${TRACK.bright} to queue` }).click();
    await pageA.getByRole("button", { name: `Play ${TRACK.deep} next in queue` }).click();
    await expect(pageB.getByText("2 tracks", { exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(pageB.locator("ol > li").first()).toContainText(TRACK.bright, {
      timeout: 20_000,
    });
    await expect(pageB.locator("ol > li").nth(1)).toContainText(TRACK.deep);
    await expect(pageB.getByText("Added by Alice").first()).toBeVisible({ timeout: 20_000 });

    await pageA.getByRole("button", { name: `Add ${TRACK.middle} to queue` }).click();
    await expect(pageB.getByText("3 tracks", { exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(pageB.getByText("Last change by Alice")).toBeVisible({ timeout: 20_000 });

    await pageB.getByRole("button", { name: `Move ${TRACK.middle} up` }).click();
    await expect(pageA.locator("ol > li").nth(1)).toContainText(TRACK.middle, {
      timeout: 20_000,
    });
    await expect(pageA.getByText("Last change by Bob")).toBeVisible({ timeout: 20_000 });

    // Keyboard-only participants can reorder with the arrow-button alternative.
    const keyboardMove = pageA.getByRole("button", { name: `Move ${TRACK.middle} down` });
    await keyboardMove.focus();
    await expect(keyboardMove).toBeFocused();
    await pageA.keyboard.press("Enter");
    await expect(pageB.locator("ol > li").nth(2)).toContainText(TRACK.middle, {
      timeout: 20_000,
    });

    await pageB.getByRole("button", { name: `Play ${TRACK.deep} now` }).click();
    await expect(pageA.getByLabel("Switch track")).toHaveValue("sample-tone-220", {
      timeout: 20_000,
    });
    await expect(pageB.getByLabel("Switch track")).toHaveValue("sample-tone-220");

    await pageB.getByRole("button", { name: `Remove ${TRACK.middle} from queue` }).click();
    await expect(pageA.getByText("2 tracks", { exact: true })).toBeVisible({ timeout: 20_000 });

    await pageA.getByLabel("New playlist name").fill("Road trip");
    await pageA.getByRole("button", { name: "Create playlist" }).click();
    await expect(pageB.getByRole("button", { name: /Road trip/ })).toBeVisible({
      timeout: 20_000,
    });

    await pageA.getByRole("button", { name: `Add ${TRACK.deep} to playlist` }).click();
    await expect(
      pageB.getByRole("list", { name: "Playlist tracks" }).getByText(TRACK.deep),
    ).toBeVisible({ timeout: 20_000 });

    await pageB.getByRole("button", { name: `Add ${TRACK.bright} to playlist` }).click();
    await expect(
      pageA.getByRole("list", { name: "Playlist tracks" }).getByText(TRACK.bright),
    ).toBeVisible({ timeout: 20_000 });

    await pageB.getByRole("button", { name: `Move ${TRACK.bright} up in playlist` }).click();
    await expect(
      pageA.getByRole("list", { name: "Playlist tracks" }).locator("li").first(),
    ).toContainText(TRACK.bright, { timeout: 20_000 });

    await pageB.getByRole("button", { name: "Rename" }).click();
    await pageB.getByLabel("Playlist name", { exact: true }).fill("Night drive");
    await pageB.getByRole("button", { name: "Save name" }).click();
    await expect(pageA.getByRole("button", { name: /Night drive/ })).toBeVisible({
      timeout: 20_000,
    });

    await pageB.getByRole("button", { name: `Remove ${TRACK.deep} from playlist` }).click();
    await expect(
      pageA.getByRole("list", { name: "Playlist tracks" }).getByText(TRACK.deep),
    ).toHaveCount(0, { timeout: 20_000 });

    await pageA.getByRole("button", { name: "Delete" }).click();
    await pageA.getByRole("button", { name: "Confirm delete" }).click();
    await expect(
      pageB.getByText("No shared playlists yet. Create one to collect tracks with your friend."),
    ).toBeVisible({ timeout: 20_000 });

    // Social: reactions and chat sync live, and room changes appear as activity.
    const socialA = pageA.getByRole("region", { name: "Room chat & activity" });
    const socialB = pageB.getByRole("region", { name: "Room chat & activity" });
    await expect(socialA.getByText(/updated the shared queue\./).first()).toBeVisible();
    await expect(socialA.getByText(/started playing/).first()).toBeVisible();

    await socialA.getByLabel("React to track").selectOption(TRACK_ID.bright);
    await socialB.getByLabel("React to track").selectOption(TRACK_ID.bright);
    await socialA.getByRole("button", { name: `Like ${TRACK.bright}`, exact: true }).click();
    await expect(
      socialA.getByRole("button", { name: `Like ${TRACK.bright}`, exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      socialB.getByRole("button", { name: `Like ${TRACK.bright}`, exact: true }),
    ).toContainText("1", { timeout: 20_000 });

    await socialB.getByRole("button", { name: `Like ${TRACK.bright}`, exact: true }).click();
    await expect(
      socialB.getByRole("button", { name: `Like ${TRACK.bright}`, exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      socialA.getByRole("button", { name: `Like ${TRACK.bright}`, exact: true }),
    ).toContainText("2", { timeout: 20_000 });

    await socialA.getByLabel("Message").fill("Hello from Alice");
    await socialA.getByRole("button", { name: "Send" }).click();
    await expect(socialB.getByText("Hello from Alice")).toBeVisible({ timeout: 20_000 });
    await socialB.getByLabel("Message").fill("Hi Alice");
    await socialB.getByRole("button", { name: "Send" }).click();
    await expect(socialA.getByText("Hi Alice")).toBeVisible({ timeout: 20_000 });

    // Reconnection: pause first, then reloading B restores the frozen position,
    // room, queue, chat, and reactions.
    await pageB.getByRole("button", { name: "Pause", exact: true }).click();
    await expect(pageA.getByRole("button", { name: "Play", exact: true })).toBeVisible({
      timeout: 20_000,
    });
    const pausedPositionBeforeReload = Number(
      await pageB.getByLabel("Playback position").inputValue(),
    );
    await pageB.reload();
    await expect(pageB.getByRole("heading", { name: roomName })).toBeVisible();
    await expect(pageB.getByLabel("Switch track")).toHaveValue("sample-tone-220");
    await expect(pageB.getByRole("button", { name: "Play", exact: true })).toBeVisible();
    const pausedPositionAfterReload = Number(
      await pageB.getByLabel("Playback position").inputValue(),
    );
    expect(Math.abs(pausedPositionAfterReload - pausedPositionBeforeReload)).toBeLessThanOrEqual(
      2_000,
    );
    await expect(pageB.getByText("2 tracks", { exact: true })).toBeVisible();
    await expect(pageB.getByText("Hello from Alice")).toBeVisible({ timeout: 20_000 });
    await expect(
      pageB.getByRole("button", { name: `Like ${TRACK.bright}`, exact: true }),
    ).toHaveAttribute("aria-pressed", "true");

    // Mobile: the room fits a narrow viewport without horizontal scrolling.
    await pageA.setViewportSize({ width: 375, height: 812 });
    await expect(pageA.getByRole("navigation", { name: "Primary" })).toBeVisible();
    await expect(socialA.getByLabel("Message")).toBeVisible();
    const overflow = await pageA.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    // End-of-track: seek near the end and let the queue auto-advance on both
    // clients. The queue is [bright, deep], so deep wraps to bright.
    await pageA.getByRole("button", { name: "Play", exact: true }).click();
    await expect(pageA.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
    const slider = pageA.getByLabel("Playback position");
    await slider.focus();
    await slider.press("End");
    await slider.press("ArrowLeft");
    await expect(pageA.getByLabel("Switch track")).toHaveValue("sample-tone-660", {
      timeout: 20_000,
    });
    await expect(pageB.getByLabel("Switch track")).toHaveValue("sample-tone-660", {
      timeout: 20_000,
    });

    // Isolation: a non-member cannot open the room by URL.
    await pageC.goto(`/rooms/${roomId}`);
    await expect(pageC.getByText("Room not found")).toBeVisible({ timeout: 20_000 });
  } finally {
    await contextA.close();
    await contextB.close();
    await contextC.close();
  }
});

test("invite cap: a room allows five outstanding invites", async ({ page }) => {
  await registerUser(page, "Owner", "owner");
  await page.getByLabel("Room name").fill("Invite Cap Room");
  await page.getByRole("button", { name: "Create room" }).click();
  await expect(page).toHaveURL(/\/rooms\/[0-9a-f-]{36}$/);

  for (let index = 0; index < 5; index += 1) {
    await page.reload();
    await page.getByRole("button", { name: "Generate invite code" }).click();
    await expect(page.getByLabel("Invite code")).toBeVisible();
  }

  await page.reload();
  await page.getByRole("button", { name: "Generate invite code" }).click();
  await expect(
    page.getByText("This room already has the maximum number of active invites."),
  ).toBeVisible();
});

test("social: friend request, notification, and acceptance across sessions", async ({
  browser,
}) => {
  const userA = { name: "Dana", email: uniqueEmail("dana") };
  const userB = { name: "Eli", email: uniqueEmail("eli") };

  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();

  try {
    await register(pageA, userA.name, userA.email);
    await register(pageB, userB.name, userB.email);

    const usernameB = await getUsername(pageB);
    expect(usernameB.length).toBeGreaterThan(0);

    // A searches for B and sends a request.
    await pageA.goto("/people");
    await pageA.getByLabel("Find people").fill(usernameB);
    await pageA.getByRole("button", { name: "Search" }).click();
    await expect(pageA.getByText(userB.name, { exact: true })).toBeVisible();
    await pageA.getByRole("button", { name: "Add" }).click();
    await expect(pageA.getByText("Friend request sent.")).toBeVisible();

    // B sees the request notification and accepts it.
    await pageB.goto("/notifications");
    await expect(pageB.getByText("Friend request", { exact: true })).toBeVisible({
      timeout: 20_000,
    });

    await pageB.goto("/people");
    await expect(pageB.getByText(userA.name, { exact: true })).toBeVisible();
    await pageB.getByRole("button", { name: "Accept" }).click();

    // A sees the accepted friendship and the acceptance notification.
    await pageA.goto("/people");
    await expect(pageA.getByText(userB.name, { exact: true })).toBeVisible({ timeout: 20_000 });

    await pageA.goto("/notifications");
    await expect(pageA.getByText("Friends now", { exact: true })).toBeVisible({
      timeout: 20_000,
    });
  } finally {
    await contextA.close();
    await contextB.close();
  }
});
