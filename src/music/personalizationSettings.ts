export const PERSONALIZATION_FLAG_KEY = "pulse.personalization.enabled";

const readLocalStorage = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const writeLocalStorage = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors in restricted environments.
  }
};

export const readPersonalizationEnabled = (): boolean => readLocalStorage(PERSONALIZATION_FLAG_KEY) === "1";

export const setPersonalizationEnabledStorage = (enabled: boolean): void => {
  writeLocalStorage(PERSONALIZATION_FLAG_KEY, enabled ? "1" : "0");
};
