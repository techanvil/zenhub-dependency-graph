import { vi } from "vitest";

/** Just enough of a browser for the store's persistence. */
export function stubBrowser(href: string, stored: Record<string, unknown>) {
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
