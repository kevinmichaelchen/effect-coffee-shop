import type { Html } from "effect/ui/html";
import type { View } from "effect/ui";
import { cn } from "#ui/lib/utils.ts";

export const Table = <M, Head extends View.Children<M>, Rows extends View.Children<M>>(
  h: Html.H<M>,
  options: { readonly head: Head; readonly rows: Rows },
) =>
  h.table
    .class("w-full border-2 border-border text-left text-sm")
    .children(h.thead.class("bg-muted").children(h.tr(options.head)), h.tbody(options.rows));

export const TableHead = <M>(h: Html.H<M>, label: string) =>
  h.th.key(label).class("px-4 py-2 font-head font-medium").children(label);

/** Rows are keyed so a refresh that reorders tickets never moves focus onto another ticket. */
export const TableRow = <M>(h: Html.H<M>, key: string) =>
  h.tr.key(key).class("border-t-2 border-border");

export const TableCell = <M>(h: Html.H<M>, className?: string) =>
  h.td.class(cn("px-4 py-2 align-top", className));
