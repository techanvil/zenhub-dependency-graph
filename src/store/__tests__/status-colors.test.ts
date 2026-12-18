import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  getDefaultStatusColors,
  getLegendStatuses,
} from "../../data/status-colors";

const meta = {
  closedStatus: "Closed",
  defaultStatusColors: { Backlog: "#b", QA: "#q", Closed: "#c" },
};

describe("getLegendStatuses", () => {
  it("lists the provider's defaults before anything is known", () => {
    expect(getLegendStatuses(meta, [], [])).toEqual([
      "Backlog",
      "QA",
      "Closed",
    ]);
  });

  it("lists the container's statuses, then closed, then the graph's others", () => {
    expect(
      getLegendStatuses(
        meta,
        [{ name: "Todo" }, { name: "Done" }],
        ["Done", "Closed", "Elsewhere"],
      ),
    ).toEqual(["Todo", "Done", "Closed", "Elsewhere"]);
  });
});

describe("getDefaultStatusColors", () => {
  it("uses the service's colour, else the default, else the palette", () => {
    const colors = getDefaultStatusColors(
      meta,
      ["Todo", "Backlog", "Doing", "Done"],
      [{ name: "Todo", color: "#t" }],
    );

    expect(colors.Todo).toBe("#t");
    expect(colors.Backlog).toBe("#b");
    // Statuses without colours take the palette's in turn.
    expect(colors.Doing).toMatch(/^#[0-9a-f]{6}$/);
    expect(colors.Done).toMatch(/^#[0-9a-f]{6}$/);
    expect(colors.Doing).not.toBe(colors.Done);
  });
});

/** Just enough of a browser for the store's persistence. */
function stubBrowser(href: string, stored: Record<string, unknown>) {
  const items = new Map(
    Object.entries(stored).map(([key, value]) => [key, JSON.stringify(value)]),
  );
  const localStorage = {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
    clear: () => items.clear(),
    key: (i: number) => [...items.keys()][i] ?? null,
    get length() {
      return items.size;
    },
  };
  const location = { href };
  const setURL = (_state: unknown, _title: string, url: string | URL) => {
    location.href = String(url);
  };
  const window = {
    location,
    localStorage,
    history: { state: null, pushState: setURL, replaceState: setURL },
    addEventListener: () => {},
    removeEventListener: () => {},
  };

  vi.stubGlobal("window", window);
  vi.stubGlobal("localStorage", localStorage);

  return {
    stored: (key: string) => {
      const value = items.get(key);
      return value === undefined ? undefined : JSON.parse(value);
    },
    searchParams: () => new URL(location.href).searchParams,
  };
}

/** The store, freshly loaded, as on opening the page. */
async function loadStore() {
  vi.resetModules();
  const atoms = await import("../atoms");
  const statusColors = await import("../status-colors");
  return { ...atoms, ...statusColors };
}

const legacyColors = { Backlog: "#111111", QA: "#222222" };

describe("status colour persistence", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("keeps using the colours that were kept for every workspace", async () => {
    const browser = stubBrowser("https://zdg.test/?workspace=Alpha", {
      pipelineColors: legacyColors,
    });
    const { store, statusColorOverridesAtom, statusColorsAtom, containerAtom } =
      await loadStore();

    expect(store.get(statusColorOverridesAtom)).toEqual(legacyColors);
    expect(store.get(statusColorsAtom)).toMatchObject(legacyColors);
    // Put in the query string under its new name, for links.
    expect(JSON.parse(browser.searchParams().get("statusColors")!)).toEqual(
      legacyColors,
    );

    // As for any other workspace.
    store.set(containerAtom, "Beta");
    expect(store.get(statusColorOverridesAtom)).toEqual(legacyColors);
  });

  it("saves changes for the workspace, leaving the old colours for others", async () => {
    const browser = stubBrowser("https://zdg.test/?workspace=Alpha", {
      pipelineColors: legacyColors,
    });
    const { store, statusColorOverridesAtom, containerAtom } =
      await loadStore();

    store.set(statusColorOverridesAtom, {
      ...store.get(statusColorOverridesAtom),
      QA: "#333333",
    });

    expect(browser.stored("statusColors-zenhub-Alpha")).toEqual({
      Backlog: "#111111",
      QA: "#333333",
    });
    expect(browser.stored("pipelineColors")).toEqual(legacyColors);

    store.set(containerAtom, "Beta");
    expect(store.get(statusColorOverridesAtom)).toEqual(legacyColors);

    store.set(containerAtom, "Alpha");
    expect(store.get(statusColorOverridesAtom)).toMatchObject({
      QA: "#333333",
    });
  });

  it("resets a workspace's colours without falling back to the old ones", async () => {
    stubBrowser("https://zdg.test/?workspace=Alpha", {
      pipelineColors: legacyColors,
    });
    const { store, statusColorOverridesAtom, statusColorsAtom } =
      await loadStore();

    store.set(statusColorOverridesAtom, {});

    expect(store.get(statusColorOverridesAtom)).toEqual({});
    expect(store.get(statusColorsAtom).Backlog).toBe("#f8d0c1");
  });

  it("saves a link's old-style colours for the link's workspace", async () => {
    const linkColors = { QA: "#444444" };
    const browser = stubBrowser(
      `https://zdg.test/?workspace=Alpha&pipelineColors=${encodeURIComponent(
        JSON.stringify(linkColors),
      )}`,
      { pipelineColors: legacyColors },
    );
    const { store, statusColorOverridesAtom } = await loadStore();

    expect(store.get(statusColorOverridesAtom)).toEqual(linkColors);
    expect(browser.stored("statusColors-zenhub-Alpha")).toEqual(linkColors);
    expect(browser.stored("pipelineColors")).toEqual(legacyColors);
    expect(browser.searchParams().has("pipelineColors")).toBe(false);
    expect(JSON.parse(browser.searchParams().get("statusColors")!)).toEqual(
      linkColors,
    );
  });

  it("keeps hidden pipelines the same way", async () => {
    stubBrowser("https://zdg.test/?workspace=Alpha", {
      pipelineHidden: { QA: true },
    });
    const { store, hiddenStatusesAtom, containerAtom } = await loadStore();

    expect(store.get(hiddenStatusesAtom)).toEqual({ QA: true });

    store.set(hiddenStatusesAtom, {});
    expect(store.get(hiddenStatusesAtom)).toEqual({});

    store.set(containerAtom, "Beta");
    expect(store.get(hiddenStatusesAtom)).toEqual({ QA: true });
  });

  it("only uses Zenhub's old settings for Zenhub", async () => {
    stubBrowser("https://zdg.test/?workspace=Alpha", {
      pipelineColors: legacyColors,
    });
    const { getLegacyStatusStorageKey } = await loadStore();

    expect(getLegacyStatusStorageKey("pipelineColors")("zenhub-Alpha")).toBe(
      "pipelineColors",
    );
    expect(
      getLegacyStatusStorageKey("pipelineColors")("other-Alpha"),
    ).toBeNull();
  });
});
