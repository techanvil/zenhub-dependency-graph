/**
 * Check if a variable is set
 *
 * @param variable The variable to check
 *
 * @return If the variable is set
 */
export const isSet = (variable: unknown): boolean => {
  return variable !== undefined && variable !== null && variable !== false;
};

/**
 * Check if a variable is empty
 *
 * @param variable The variable to check
 *
 * @return If the variable is empty
 */
export const isEmpty = (variable: unknown): boolean => {
  return !isSet(variable) || (variable as { length?: number })?.length === 0;
};

export function shallowEqual(obj1: unknown, obj2: unknown): boolean {
  // Check if both objects are strictly equal
  if (obj1 === obj2) {
    return true;
  }

  // Check if either object is null or not an object
  if (
    typeof obj1 !== "object" ||
    obj1 === null ||
    typeof obj2 !== "object" ||
    obj2 === null
  ) {
    return false;
  }

  // Get the keys of both objects
  const keys1 = Object.keys(obj1);
  const keys2 = Object.keys(obj2);

  // Check if the number of keys is the same
  if (keys1.length !== keys2.length) {
    return false;
  }

  // Check if all keys and their values are shallow equal
  const record1 = obj1 as Record<string, unknown>;
  const record2 = obj2 as Record<string, unknown>;
  for (const key of keys1) {
    if (!keys2.includes(key) || record1[key] !== record2[key]) {
      return false;
    }
  }

  // Objects are shallow equal
  return true;
}

export function deepEquals(obj1: unknown, obj2: unknown): boolean {
  // Check if both arguments are objects
  if (
    typeof obj1 !== "object" ||
    obj1 === null ||
    typeof obj2 !== "object" ||
    obj2 === null
  ) {
    return obj1 === obj2;
  }

  // Get the keys of both objects
  const keys1 = Object.keys(obj1);
  const keys2 = Object.keys(obj2);

  // Check if the number of keys is the same
  if (keys1.length !== keys2.length) {
    return false;
  }

  // Check if all keys are the same
  for (const key of keys1) {
    if (!keys2.includes(key)) {
      return false;
    }

    // Recursively check deep equality for nested objects
    if (
      !deepEquals(
        (obj1 as Record<string, unknown>)[key],
        (obj2 as Record<string, unknown>)[key],
      )
    ) {
      return false;
    }
  }

  // If all checks pass, the objects are deeply equal
  return true;
}

/** The text with its first letter in upper case, e.g. for a provider's term. */
export function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * How to refer to an issue in text: "#123" for an issue number, or the
 * display id as it is when it already says which issue, e.g. "repo#123".
 */
export function formatIssueReference(displayId: string): string {
  return /^\d+$/.test(displayId) ? `#${displayId}` : displayId;
}
