import { afterEach, describe, expect, it, vi } from "vitest";

import { stubBrowser } from "../../test/stub-browser";

/** The store, freshly loaded, as on opening the page. */
async function loadStore() {
  vi.resetModules();
  return import("../atoms");
}

describe("switchProviderAtom", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("chooses again what was chosen on switching back", async () => {
    const browser = stubBrowser(
      "https://zdg.test/?workspace=Alpha&epic=12&sprint=Sprint+3&coordinateOverrides=%7B%7D",
      {},
    );
    const atoms = await loadStore();
    const { store } = atoms;

    store.set(atoms.switchProviderAtom, "github");

    expect(store.get(atoms.providerIdAtom)).toBe("github");
    expect(store.get(atoms.containerAtom)).toBe("");
    expect(store.get(atoms.rootAtom)).toBe("");
    expect(store.get(atoms.iterationAtom)).toBe("");
    // They were for the Zenhub epic's graph.
    expect(browser.searchParams().has("coordinateOverrides")).toBe(false);

    store.set(atoms.containerAtom, "octo-org/1");
    store.set(atoms.rootAtom, "octo-org/app#5");
    store.set(atoms.switchProviderAtom, "zenhub");

    expect(store.get(atoms.containerAtom)).toBe("Alpha");
    expect(store.get(atoms.rootAtom)).toBe("12");
    expect(store.get(atoms.iterationAtom)).toBe("Sprint 3");
    expect(browser.searchParams().get("epic")).toBe("12");

    store.set(atoms.switchProviderAtom, "github");

    expect(store.get(atoms.containerAtom)).toBe("octo-org/1");
    expect(store.get(atoms.rootAtom)).toBe("octo-org/app#5");
    expect(store.get(atoms.iterationAtom)).toBe("");
  });

  it("remembers each provider's choice after reloading", async () => {
    stubBrowser("https://zdg.test/?workspace=Alpha&epic=12", {});
    let atoms = await loadStore();

    atoms.store.set(atoms.switchProviderAtom, "github");

    atoms = await loadStore();
    atoms.store.set(atoms.switchProviderAtom, "zenhub");

    expect(atoms.store.get(atoms.containerAtom)).toBe("Alpha");
    expect(atoms.store.get(atoms.rootAtom)).toBe("12");
  });

  it("does nothing when switching to the current provider", async () => {
    stubBrowser("https://zdg.test/?workspace=Alpha&epic=12", {});
    const atoms = await loadStore();

    atoms.store.set(atoms.switchProviderAtom, "zenhub");

    expect(atoms.store.get(atoms.containerAtom)).toBe("Alpha");
    expect(atoms.store.get(atoms.rootAtom)).toBe("12");
  });
});

describe("links from before there were other providers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("are for Zenhub, whichever provider was last used", async () => {
    const browser = stubBrowser("https://zdg.test/?workspace=Alpha&epic=12", {
      source: "github",
    });
    const atoms = await loadStore();

    expect(atoms.store.get(atoms.providerIdAtom)).toBe("zenhub");
    expect(atoms.store.get(atoms.containerAtom)).toBe("Alpha");
    expect(atoms.store.get(atoms.rootAtom)).toBe("12");
    expect(browser.searchParams().get("source")).toBe("zenhub");
  });

  it("don't change the provider of a link that says it", async () => {
    stubBrowser("https://zdg.test/?source=github&workspace=octo-org%2F1", {
      source: "zenhub",
    });
    const atoms = await loadStore();

    expect(atoms.store.get(atoms.providerIdAtom)).toBe("github");
  });

  it("don't change the provider when nothing's chosen", async () => {
    stubBrowser("https://zdg.test/", { source: "github" });
    const atoms = await loadStore();

    expect(atoms.store.get(atoms.providerIdAtom)).toBe("github");
  });
});
