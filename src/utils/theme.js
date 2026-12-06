const STORAGE_KEY = "theme";

// A saved choice from the toggle wins; otherwise follow the device setting.
// Keep this logic in sync with the inline script in index.html.
export const getInitialTheme = () => {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored === "light" || stored === "dark") return stored;
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
};

export const applyTheme = (theme) => {
  document.documentElement.dataset.theme = theme;
};

export const saveTheme = (theme) => {
  localStorage.setItem(STORAGE_KEY, theme);
};
