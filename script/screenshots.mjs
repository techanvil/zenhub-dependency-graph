/**
 * Takes the README's screenshots, of the app showing made-up data (see
 * screenshot-fixtures.mjs), and saves them to docs/screenshots/.
 *
 * Runs the dev server, and answers the app's requests to GitHub's GraphQL
 * API itself, so no token or network access is needed.
 *
 * Usage: npm run screenshots
 *
 * Uses Playwright's Chromium if it's installed (`npx playwright install
 * chromium`), and the system's Chrome otherwise.
 */
import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { chromium } from "playwright";
import { createServer } from "vite";

import {
  ITERATION,
  OWNER,
  PROJECT_NUMBER,
  REPO,
  ROOT_NUMBER,
  getResponse,
} from "./screenshot-fixtures.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(repoRoot, "docs", "screenshots");

const VIEWPORT = { width: 1440, height: 900 };

// The image shown for links to the app, e.g. in chat apps and search
// results, at the size they expect.
const SOCIAL_PREVIEW_PATH = join(repoRoot, "public", "social-preview.png");
const SOCIAL_PREVIEW_VIEWPORT = { width: 1200, height: 630 };

const appSettings = {
  showIssueDetails: true,
  showNonEpicIssues: true,
  showSelfContainedIssues: true,
  animateGraphChanges: false,
};

async function launchBrowser() {
  try {
    return await chromium.launch();
  } catch (error) {
    console.warn(
      "Playwright's Chromium isn't installed, so using Chrome instead.",
    );
    return chromium.launch({ channel: "chrome" });
  }
}

async function startServer() {
  const server = await createServer({
    root: repoRoot,
    logLevel: "error",
    server: { port: 3100, strictPort: false },
  });
  await server.listen();

  return server;
}

async function openApp(browser, baseUrl, { colorMode, viewport = VIEWPORT }) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 2,
    colorScheme: colorMode,
  });

  await context.addInitScript(
    ({ colorMode }) => {
      // Only on first load, so what the app saves is kept on reloading.
      if (localStorage.getItem("githubToken")) return;

      localStorage.setItem("githubToken", JSON.stringify("made-up-token"));
      localStorage.setItem("colorModePreference", JSON.stringify(colorMode));
    },
    { colorMode },
  );

  await context.route("https://api.github.com/graphql", async (route) => {
    const { query, operationName, variables } = route.request().postDataJSON();
    const name =
      operationName ?? query.match(/(?:query|mutation)\s+(\w+)/)?.[1];
    const response = getResponse(name, variables);

    if (!response) {
      console.warn(`No made-up response for ${name}.`);
      return route.fulfill({
        json: { errors: [{ message: `No made-up response for ${name}` }] },
      });
    }

    return route.fulfill({ json: response });
  });

  const page = await context.newPage();
  page.on("pageerror", (error) => console.warn("Page error:", error.message));

  const url = new URL(baseUrl);
  url.searchParams.set("source", "github");
  url.searchParams.set("workspace", `${OWNER}/${PROJECT_NUMBER}`);
  url.searchParams.set("epic", `${OWNER}/${REPO}#${ROOT_NUMBER}`);
  url.searchParams.set("sprint", ITERATION);
  url.searchParams.set("appSettings", JSON.stringify(appSettings));

  await page.goto(url.href);
  await page.locator(".zdg-node").first().waitFor();
  await settle(page);

  return { context, page };
}

/** Waits for transitions and fonts, so the shot is of the graph at rest. */
async function settle(page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1500);
}

async function shoot(page, name, locator) {
  const path = name.endsWith(".png") ? name : join(outDir, `${name}.png`);
  await (locator ?? page).screenshot({ path, animations: "disabled" });
  console.log(`Saved ${path}`);
}

async function hoverNode(page, issueId) {
  const node = page.locator(`.zdg-node[data-issue-id="${issueId}"]`);
  await node.hover();
  return node;
}

async function takeScreenshots(browser, baseUrl) {
  for (const colorMode of ["light", "dark"]) {
    const { context, page } = await openApp(browser, baseUrl, { colorMode });

    await shoot(page, `graph-${colorMode}`);

    if (colorMode === "light") {
      // An issue's preview, opened from its info icon.
      const node = await hoverNode(page, "I_rocket_105");
      await node.locator(".zdg-info-icon").click();
      await page.locator(".zdg-issue-preview-popup").waitFor();
      await settle(page);
      await shoot(page, "issue-preview");
      await page.keyboard.press("Escape");
      await page.mouse.move(0, 0);

      // The legend, beside the graph.
      await page.getByRole("button", { name: "Legend" }).click();
      await settle(page);
      await shoot(page, "legend");
      await page.getByRole("button", { name: "Legend" }).click();

      // The settings.
      await page.getByRole("button", { name: "Menu" }).click();
      await page.getByRole("menuitem", { name: "Settings" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.waitFor();
      await dialog.getByRole("tab", { name: "Display" }).click();
      await settle(page);
      await shoot(page, "settings", dialog);
    }

    await context.close();
  }
}

async function takeSocialPreview(browser, baseUrl) {
  const { context, page } = await openApp(browser, baseUrl, {
    colorMode: "light",
    viewport: SOCIAL_PREVIEW_VIEWPORT,
  });

  await shoot(page, SOCIAL_PREVIEW_PATH);
  await context.close();
}

await mkdir(outDir, { recursive: true });

const server = await startServer();
const browser = await launchBrowser();

try {
  const baseUrl = server.resolvedUrls.local[0];
  await takeScreenshots(browser, baseUrl);
  await takeSocialPreview(browser, baseUrl);
} finally {
  await browser.close();
  await server.close();
}
