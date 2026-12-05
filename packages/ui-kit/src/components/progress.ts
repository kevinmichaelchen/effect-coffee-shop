import type { Html } from "effect/ui/html";

/** A 0-100 progress bar. The width carries the value, so no inline style is needed. */
export const Progress = <M>(h: Html.H<M>, value: number) =>
  h.progress
    .attrs({
      max: "100",
      value: String(Math.min(Math.max(Math.round(value), 0), 100)),
      "aria-label": "Progress",
    })
    .class(
      "h-1.5 w-full appearance-none overflow-hidden border-2 bg-background [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-background [&::-webkit-progress-value]:bg-primary",
    );
