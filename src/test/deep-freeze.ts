/**
 * Freezes a value and everything in it, so that code changing it throws (test
 * files are ES modules, so they're in strict mode).
 */
export function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(deepFreeze);
  }

  return value;
}
