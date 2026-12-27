import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  PERSONALIZATION_FLAG_KEY,
  readPersonalizationEnabled,
  setPersonalizationEnabledStorage,
} from "../music/personalizationSettings";

describe("personalizationSettings", () => {
  beforeEach(() => {
    const storage = new Map<string, string>();
    Object.defineProperty(globalThis, "localStorage", {
      value: {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => {
          storage.set(key, String(value));
        },
        removeItem: (key: string) => {
          storage.delete(key);
        },
      },
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    localStorage.removeItem(PERSONALIZATION_FLAG_KEY);
  });

  it("defaults to disabled when flag is missing", () => {
    expect(readPersonalizationEnabled()).toBe(false);
  });

  it("persists enabled state", () => {
    setPersonalizationEnabledStorage(true);
    expect(localStorage.getItem(PERSONALIZATION_FLAG_KEY)).toBe("1");
    expect(readPersonalizationEnabled()).toBe(true);
  });

  it("persists disabled state", () => {
    setPersonalizationEnabledStorage(false);
    expect(localStorage.getItem(PERSONALIZATION_FLAG_KEY)).toBe("0");
    expect(readPersonalizationEnabled()).toBe(false);
  });
});
