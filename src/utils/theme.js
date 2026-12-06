// Dark mode is still being rolled out page by page. Until every page is
// converted, the toggle is only available in dev (or with VITE_DARK_MODE=true),
// so regular users never see a half-finished dark theme.
export const DARK_MODE_ENABLED =
  import.meta.env.DEV || import.meta.env.VITE_DARK_MODE === "true";

const STORAGE_KEY = "theme";

export const getInitialTheme = () => {
  if (!DARK_MODE_ENABLED) return "light";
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
