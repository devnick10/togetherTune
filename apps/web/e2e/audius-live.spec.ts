import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const PASSWORD = "password123";
const AUDIUS_API_BASE = (process.env.E2E_AUDIUS_API_URL ?? "https://api.audius.co").replace(
  /\/+$/,
  "",
);
const AUDIUS_TRACK_ID = process.env.E2E_AUDIUS_TRACK_ID ?? "YmJWK";
const AUDIUS_STREAM_TTL_MS = 5 * 60_000;
const LIVE_ENABLED = process.env.AUDIUS_LIVE_E2E === "1";
const EXPIRY_ENABLED = process.env.AUDIUS_EXPIRY_E2E === "1";

interface AudiusTrackResult {
  id: string;
  title: string;
  user?: { name?: string | null };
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

async function fetchAudiusTrack(request: APIRequestContext): Promise<AudiusTrackResult> {
  const response = await request.get(
    `${AUDIUS_API_BASE}/v1/tracks/${encodeURIComponent(AUDIUS_TRACK_ID)}?app_name=TogetherTune`,
  );
  expect(response.ok(), `Audius track ${AUDIUS_TRACK_ID} fetch failed`).toBeTruthy();
  const body = (await response.json()) as { data?: AudiusTrackResult };
  const track = body.data;
  expect(track?.id, "Audius track response missing id").toBeTruthy();
  expect(track?.title, "Audius track response missing title").toBeTruthy();
  return track as AudiusTrackResult;
}

async function createRoomWithInvite(
  pageA: Page,
  pageB: Page,
  nameA: string,
  nameB: string,
): Promise<string> {
  await register(pageA, nameA, uniqueEmail("audius-a"));
  await register(pageB, nameB, uniqueEmail("audius-b"));

  const roomName = "Audius live validation room";
  await pageA.getByLabel("Room name").fill(roomName);
  await pageA.getByRole("button", { name: "Create room" }).click();
  await expect(pageA).toHaveURL(/\/rooms\/[0-9a-f-]{36}$/);
  const roomId = pageA.url().split("/").pop() ?? "";
  expect(roomId).toHaveLength(36);

  await pageA.getByRole("button", { name: "Generate invite code" }).click();
  const invite = pageA.getByLabel("Invite code");
  await expect(invite).toBeVisible();
  const inviteCode = (await invite.textContent())?.trim() ?? "";

  await pageB.getByLabel("Invite code").fill(inviteCode);
  await pageB.getByRole("button", { name: "Join room" }).click();
  await expect(pageB).toHaveURL(new RegExp(`/rooms/${roomId}$`));
  await expect(pageA.getByText(nameB, { exact: true })).toBeVisible({ timeout: 20_000 });
  return roomId;
}

function queueSection(page: Page) {
  return page.locator("section", {
    has: page.getByRole("heading", { name: "Shared queue" }),
  });
}

async function addAudiusTrackToQueue(page: Page, title: string): Promise<void> {
  const queue = queueSection(page);
  await queue.getByLabel("Search Audius").fill(title);
  await queue.getByRole("button", { name: "Search" }).click();
  const add = queue.getByRole("button", { name: `Add ${title} to queue` });
  await expect(add).toBeVisible({ timeout: 30_000 });
  await add.click();
}

function signatureExpiryMs(streamUrl: string): number {
  const url = new URL(streamUrl);
  const signature = url.searchParams.get("signature");
  if (!signature) {
    throw new Error("Stream URL has no signature");
  }
  const outer = JSON.parse(signature) as { data?: string };
  if (typeof outer.data !== "string") {
    throw new Error("Stream signature missing data");
  }
  const inner = JSON.parse(outer.data) as { timestamp?: number };
  if (typeof inner.timestamp !== "number") {
    throw new Error("Stream signature missing timestamp");
  }
  const timestampMs = inner.timestamp < 10_000_000_000 ? inner.timestamp * 1_000 : inner.timestamp;
  return timestampMs + AUDIUS_STREAM_TTL_MS;
}

test("live Audius: two browser sessions play and stay coordinated", async ({
  browser,
  request,
}) => {
  test.skip(!LIVE_ENABLED, "Set AUDIUS_LIVE_E2E=1 to run the real Audius browser test.");
  test.setTimeout(150_000);

  const track = await fetchAudiusTrack(request);
  const contextA = await browser.newContext();
  const contextB = await browser.newContext();
  const pageA = await contextA.newPage();
  const pageB = await contextB.newPage();
  const streamRequestsA: string[] = [];
  const streamRequestsB: string[] = [];
  const trackStream = (url: string) => url.includes("/stream") || url.includes("/cidstream/");

  pageA.on("request", (requestEvent) => {
    if (trackStream(requestEvent.url())) {
      streamRequestsA.push(requestEvent.url());
    }
  });
  pageB.on("request", (requestEvent) => {
    if (trackStream(requestEvent.url())) {
      streamRequestsB.push(requestEvent.url());
    }
  });

  try {
    await createRoomWithInvite(pageA, pageB, "Audius Alice", "Audius Bob");
    await addAudiusTrackToQueue(pageA, track.title);

    await expect(pageB.getByText("1 track", { exact: true })).toBeVisible({ timeout: 20_000 });
    await queueSection(pageA)
      .getByRole("button", { name: `Play ${track.title} now` })
      .click();

    await expect(pageA.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
    await expect(pageB.getByRole("button", { name: "Pause", exact: true })).toBeVisible({
      timeout: 20_000,
    });
    await expect(pageA.getByLabel("Switch track")).toHaveValue(`audius:${track.id}`);
    await expect(pageB.getByLabel("Switch track")).toHaveValue(`audius:${track.id}`, {
      timeout: 20_000,
    });
    await expect(pageA.getByText(/Experimental provider:/)).toBeVisible();
    await expect(pageB.getByText(/Experimental provider:/)).toBeVisible();

    await expect.poll(() => streamRequestsA.length, { timeout: 20_000 }).toBeGreaterThan(0);
    await expect.poll(() => streamRequestsB.length, { timeout: 20_000 }).toBeGreaterThan(0);

    await pageB.getByRole("button", { name: "Pause", exact: true }).click();
    await expect(pageA.getByRole("button", { name: "Play", exact: true })).toBeVisible({
      timeout: 20_000,
    });

    await pageB.getByRole("button", { name: "Play", exact: true }).click();
    await expect(pageA.getByRole("button", { name: "Pause", exact: true })).toBeVisible({
      timeout: 20_000,
    });

    await pageA.getByLabel("Playback position").focus();
    await pageA.getByLabel("Playback position").press("ArrowRight");
    await expect
      .poll(async () => Number(await pageB.getByLabel("Playback position").inputValue()), {
        timeout: 20_000,
      })
      .toBeGreaterThanOrEqual(500);

    await pageA.reload();
    await expect(pageA.getByLabel("Switch track")).toHaveValue(`audius:${track.id}`, {
      timeout: 20_000,
    });
    await expect(pageA.getByRole("button", { name: "Pause", exact: true })).toBeVisible({
      timeout: 20_000,
    });
    await expect(pageB.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
  } finally {
    await contextA.close();
    await contextB.close();
  }
});

test("live Audius: app refreshes the stream URL after the five-minute client TTL", async ({
  browser,
  request,
}) => {
  test.skip(!EXPIRY_ENABLED, "Set AUDIUS_EXPIRY_E2E=1 to run the five-minute client refresh test.");
  test.setTimeout(8 * 60_000);

  const track = await fetchAudiusTrack(request);
  const context = await browser.newContext();
  const page = await context.newPage();
  const streamRequests: string[] = [];
  let firstStreamUrl: string | null = null;

  page.on("request", (requestEvent) => {
    if (requestEvent.url().includes("/stream") || requestEvent.url().includes("/cidstream/")) {
      streamRequests.push(requestEvent.url());
    }
  });
  page.on("response", (response) => {
    if (!firstStreamUrl && response.url().includes(`/v1/tracks/${track.id}/stream`)) {
      void response
        .json()
        .then((body: { data?: string }) => {
          firstStreamUrl ??= body.data ?? null;
        })
        .catch(() => {});
    }
  });

  try {
    await register(page, "Expiry Alice", uniqueEmail("audius-expiry"));
    await page.getByLabel("Room name").fill("Audius expiry room");
    await page.getByRole("button", { name: "Create room" }).click();
    await expect(page).toHaveURL(/\/rooms\/[0-9a-f-]{36}$/);

    await addAudiusTrackToQueue(page, track.title);
    await queueSection(page)
      .getByRole("button", { name: `Play ${track.title} now` })
      .click();
    await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
    await expect.poll(() => firstStreamUrl, { timeout: 20_000 }).not.toBeNull();

    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();

    const firstUrl = firstStreamUrl as string;
    const expiresAt = signatureExpiryMs(firstUrl);
    const waitMs = Math.max(0, expiresAt + 3_000 - Date.now());
    console.log(`Waiting ${Math.ceil(waitMs / 1_000)}s for the app's five-minute stream TTL…`);
    await page.waitForTimeout(waitMs);

    const staleResponse = await request.head(firstUrl);
    console.log(
      `Signed URL still returned HTTP ${staleResponse.status()} after the client TTL; ` +
        "Audius content nodes currently accept cidstream signatures for up to 48 hours.",
    );

    const cidStreamCount = () => streamRequests.filter((url) => url.includes("/cidstream/")).length;
    const beforeRefresh = cidStreamCount();
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible({
      timeout: 20_000,
    });
    await expect.poll(cidStreamCount, { timeout: 20_000 }).toBeGreaterThan(beforeRefresh);

    const refreshedUrls = streamRequests.filter(
      (url) => url.includes("/cidstream/") && url !== firstUrl,
    );
    expect(refreshedUrls.length).toBeGreaterThan(0);
    const secondStreamUrl = refreshedUrls[refreshedUrls.length - 1];
    expect(secondStreamUrl).not.toBe(firstUrl);
    expect(signatureExpiryMs(secondStreamUrl)).toBeGreaterThan(Date.now());
  } finally {
    await context.close();
  }
});
