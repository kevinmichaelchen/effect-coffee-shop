import { Option, Schema } from "effect";
import type { Html } from "effect/ui/html";
import { Button } from "#ui/components/button.ts";

export const ThemePreference = Schema.Literals(["light", "dark"]);
export type ThemePreference = typeof ThemePreference.Type;

export const themeStorageKey = "coffee-shop-theme";

/** The theme the last page load saved, or light. */
export const readTheme = (): ThemePreference =>
  Option.getOrElse(
    Schema.decodeUnknownOption(ThemePreference)(window.localStorage.getItem(themeStorageKey)),
    () => "light",
  );

/** Makes the document dark for a dark theme, and remembers the choice. */
export const applyTheme = (theme: ThemePreference): void => {
  document.documentElement.classList.toggle("dark", theme === "dark");
  window.localStorage.setItem(themeStorageKey, theme);
};

export const toggledTheme = (theme: ThemePreference): ThemePreference =>
  theme === "light" ? "dark" : "light";

export const ThemeToggle = <M>(
  h: Html.H<M>,
  props: {
    readonly theme: ThemePreference;
    readonly compact?: boolean;
    readonly onToggle: M;
  },
) => {
  const isDark = props.theme === "dark";
  const label = isDark ? "Switch to light" : "Switch to dark";
  const glyph = isDark ? "☀" : "☾";
  return props.compact === true
    ? Button(h, { size: "icon", variant: "outline" })
        .attrs({ title: label, "aria-label": label })
        .on("click", props.onToggle)
        .children(glyph)
    : Button(h, { size: "md", variant: "outline" })
        .attr("title", label)
        .on("click", props.onToggle)
        .children(`${glyph} ${label}`);
};
