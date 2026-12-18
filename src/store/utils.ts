import { atom, type Getter, type WritableAtom } from "jotai";
import { atomWithStorage } from "jotai/utils";

/**
 * An atom set with a plain value, like those from `atomWithParameterPersistence`
 * and `atomWithQueryParameter`.
 */
export type ValueAtom<T> = WritableAtom<T, [T], void>;

interface BootstrapOptions<T> {
  parse?: (value: any) => T;
  isObject?: boolean;
  /** `key` will be used if not provided, or if it returns nothing. */
  getLocalStorageKey?: () => string | null;
  toLocalStorageValue?: (value: T) => unknown;
}

interface RuntimeOptions {
  /** `key` will be used if not provided, or if it returns nothing. */
  getLocalStorageKey?: (get: Getter) => string | null;
}

export function atomWithParameterPersistence<T>(
  key: string,
  initialValue: T,
  {
    bootstrapOptions = {},
    runtimeOptions = {},
  }: {
    bootstrapOptions?: BootstrapOptions<T>;
    runtimeOptions?: RuntimeOptions;
  } = {},
): ValueAtom<T> {
  bootstrapParameter(key, bootstrapOptions);

  const storageAtom: {
    key: string | null;
    atom: ReturnType<typeof atomWithStorage<T>> | null;
  } = {
    key: null,
    atom: null,
  };

  function getStorageAtom(get: Getter) {
    const storageKey = runtimeOptions.getLocalStorageKey?.(get) || key;

    if (storageAtom.key !== storageKey || !storageAtom.atom) {
      storageAtom.key = storageKey;
      storageAtom.atom = atomWithStorage(storageKey, initialValue, undefined, {
        getOnInit: true,
      });
    }

    return storageAtom.atom;
  }

  return atom(
    (get) => {
      const atom = getStorageAtom(get);
      return get(atom);
    },
    (get, set, value: T) => {
      const url = new URL(window.location.href);

      const atom = getStorageAtom(get);
      set(atom, value);

      if (value) {
        url.searchParams.set(
          key,
          typeof value === "object" ? JSON.stringify(value) : String(value),
        );
      } else {
        url.searchParams.delete(key);
      }
      window.history.pushState({}, "", url);
    },
  );
}

export function bootstrapParameter<T>(
  key: string,
  {
    parse = (v) => v,
    isObject,
    getLocalStorageKey,
    toLocalStorageValue,
  }: BootstrapOptions<T>,
) {
  const url = new URL(window.location.href);

  if (url.searchParams.has(key)) {
    // `has` is checked above, so the value is there.
    const paramValue = url.searchParams.get(key)!;
    const value = isObject ? parse(JSON.parse(paramValue)) : parse(paramValue);

    const localStorageKey = getLocalStorageKey?.() || key;
    const localStorageValue = toLocalStorageValue?.(value) || value;

    // Local storage is always JSON.stringified.
    localStorage.setItem(localStorageKey, JSON.stringify(localStorageValue));
  } else {
    const localStorageKey = getLocalStorageKey?.() || key;

    const localValue = localStorage.getItem(localStorageKey);
    if (!localValue) return;

    let parsedValue;
    try {
      parsedValue = JSON.parse(localValue);
    } catch (err) {
      console.log("JSON parse error", err);
    }
    if (parsedValue) {
      url.searchParams.set(
        key,
        isObject ? JSON.stringify(parsedValue) : String(parsedValue),
      );
      window.history.pushState({}, "", url);
    }
  }
}

export function atomWithQueryParameter<T>(
  key: string,
  initialValue: T,
  { parse = (value) => value as T }: { parse?: (value: string) => T } = {},
): ValueAtom<T> {
  const url = new URL(window.location.href);

  if (url.searchParams.has(key)) {
    initialValue = parse(url.searchParams.get(key)!);
  }

  const queryAtom = atom(initialValue);

  return atom(
    (get) => {
      return get(queryAtom);
    },
    (get, set, value: T) => {
      const url = new URL(window.location.href);

      set(queryAtom, value);

      if (value) {
        url.searchParams.set(key, String(value));
      } else {
        url.searchParams.delete(key);
      }
      window.history.pushState({}, "", url);
    },
  );
}

interface ScopedPersistenceOptions {
  /** The scope the setting is for now, e.g. the provider and container. */
  getScope: (get: Getter) => string | null;
  /** The scope the page was loaded with, from the query string. */
  getBootstrapScope: () => string | null;
  /** Where the setting for the scope is kept in local storage. */
  getStorageKey: (scope: string) => string;
  /** Where the setting was kept before it was kept by scope. */
  legacy?: {
    /** The query parameter it was kept in. */
    param: string;
    /** Its local storage key, if the scope used to share it. */
    getStorageKey: (scope: string) => string | null;
  };
}

function readStoredJSON<T>(key: string): T | null {
  const value = localStorage.getItem(key);
  if (value === null) return null;

  try {
    return JSON.parse(value);
  } catch (err) {
    console.log("JSON parse error", err);
    return null;
  }
}

/**
 * A setting kept in local storage for each scope, e.g. for each provider and
 * container, as the things it's about (such as statuses) differ by scope.
 * It's null for a scope it hasn't been set for, other than to the setting it
 * was before it was kept by scope (see `legacy`), which is left in place so
 * that every scope can still use it until it's set there.
 *
 * Like `atomWithParameterPersistence`, it's put in the query string as
 * `param`, so a link carries it, and a link's is saved for the link's scope
 * when it's opened. `useSyncScopedParameter` keeps the query string up to
 * date as the scope changes.
 */
export function atomWithScopedPersistence<T extends object>(
  param: string,
  {
    getScope,
    getBootstrapScope,
    getStorageKey,
    legacy,
  }: ScopedPersistenceOptions,
): WritableAtom<T | null, [T | null], void> {
  function read(scope: string): T | null {
    const value = readStoredJSON<T>(getStorageKey(scope));
    if (value !== null) return value;

    const legacyKey = legacy?.getStorageKey(scope);
    return legacyKey ? readStoredJSON<T>(legacyKey) : null;
  }

  // Bootstrap from the query string, or put the setting in it.
  const url = new URL(window.location.href);
  const bootstrapScope = getBootstrapScope();
  const paramName = url.searchParams.has(param)
    ? param
    : legacy && url.searchParams.has(legacy.param)
      ? legacy.param
      : null;

  if (bootstrapScope) {
    if (paramName) {
      try {
        const value = JSON.parse(url.searchParams.get(paramName)!);
        localStorage.setItem(
          getStorageKey(bootstrapScope),
          JSON.stringify(value),
        );
      } catch (err) {
        console.log("JSON parse error", err);
      }
    }

    if (legacy) {
      url.searchParams.delete(legacy.param);
    }
    setSearchParam(url, param, read(bootstrapScope));
    window.history.replaceState(window.history.state, "", url);
  }

  // Bumped on writes, as local storage is read directly.
  const versionAtom = atom(0);

  return atom(
    (get) => {
      get(versionAtom);
      const scope = getScope(get);
      return scope ? read(scope) : null;
    },
    (get, set, value: T | null) => {
      const scope = getScope(get);
      if (!scope) return;

      if (value === null) {
        localStorage.removeItem(getStorageKey(scope));
      } else {
        localStorage.setItem(getStorageKey(scope), JSON.stringify(value));
      }
      set(versionAtom, (version) => version + 1);
    },
  );
}

/** Sets the object as the parameter, or removes it if it's null or empty. */
export function setSearchParam(url: URL, param: string, value: object | null) {
  if (value && Object.keys(value).length) {
    url.searchParams.set(param, JSON.stringify(value));
  } else {
    url.searchParams.delete(param);
  }
}
