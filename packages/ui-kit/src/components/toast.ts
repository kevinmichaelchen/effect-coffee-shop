import { cn } from "#ui/lib/utils.ts";

export type ToastKind = "success" | "error";

/** Where the toast stack sits: the top center, over everything, including open dialogs. */
export const toastViewportClass =
  "m-0 inset-x-0 top-4 bottom-auto mx-auto grid w-full max-w-md gap-2 overflow-visible border-0 bg-transparent p-0 px-4";

/** One toast of the `effect/ui/kit` ToastProvider, colored by its `data-type`. */
export const toastClass = cn(
  "pointer-events-auto flex w-full items-center justify-between gap-3 rounded border-2 px-4 py-3 shadow-md",
  "transition-all duration-200 data-[starting-style]:-translate-y-2 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0",
  "data-[limited]:hidden",
  "data-[type=success]:bg-alert-success data-[type=success]:text-alert-success-foreground data-[type=success]:border-alert-success-foreground",
  "data-[type=error]:bg-alert-error data-[type=error]:text-alert-error-foreground data-[type=error]:border-alert-error-foreground",
);

export const toastCloseClass = "font-head cursor-pointer";
