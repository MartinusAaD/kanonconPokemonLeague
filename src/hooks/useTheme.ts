import { useCallback, useEffect, useState } from "react";
import { applyTheme, getInitialTheme, saveTheme } from "../utils/theme";
import type { Theme } from "../utils/theme";

export const useTheme = () => {
  const [theme, setTheme] = useState(getInitialTheme);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: Theme = prev === "dark" ? "light" : "dark";
      saveTheme(next);
      return next;
    });
  }, []);

  return { theme, toggleTheme };
};
