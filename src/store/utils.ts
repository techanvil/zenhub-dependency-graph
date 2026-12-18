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
