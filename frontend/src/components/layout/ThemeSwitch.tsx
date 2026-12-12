import { createContext, useContext, useLayoutEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";

type Theme = "light" | "dark";
const storageKey = "rha-theme";
export const ThemeContext = createContext<{ theme: Theme; select: (theme: Theme) => void } | null>(
  null,
);

export function useAppTheme() {
  const [theme, select] = useState<Theme>(() => {
    try {
      return localStorage.getItem(storageKey) === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", theme === "dark");
    const styles = getComputedStyle(root);
    document.querySelector('meta[name="color-scheme"]')?.setAttribute("content", styles.colorScheme);
    const header = styles.getPropertyValue("--header-background").trim();
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", header);
    try {
      localStorage.setItem(storageKey, theme);
    } catch {
      // Private browsing may restrict storage. The current session still works.
    }
  }, [theme]);

  return { theme, select };
}

export function ThemeSwitch() {
  const settings = useContext(ThemeContext);
  if (!settings) return null;

  return (
    <div
      className="theme-switch"
      role="group"
      aria-label="화면 모드"
    >
      {(
        [
          ["light", "화이트 모드", Sun],
          ["dark", "다크 모드", Moon],
        ] as const
      ).map(([mode, label, Icon]) => (
        <Button
          key={mode}
          type="button"
          variant="ghost"
          size="icon"
          aria-label={label}
          title={label}
          aria-pressed={settings.theme === mode}
          onClick={() => settings.select(mode)}
        >
          <Icon aria-hidden="true" />
        </Button>
      ))}
    </div>
  );
}
