import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import { Dialog, type DialogDismissReason } from "effect/ui/kit";
import { cn } from "#ui/lib/utils.ts";
import { buttonClass, type ButtonStyle } from "#ui/components/button.ts";

export type OverlayPlacement = "center" | "right";

const panelPlacement = {
  center: "fixed inset-0 m-auto h-fit max-w-xl w-[calc(100%-2rem)] border-2 shadow-lg",
  right: "fixed inset-y-0 right-0 h-full w-[min(24rem,100%)] border-l-2",
} satisfies Record<OverlayPlacement, string>;

/** Fades the backdrop and panel in and out; the kit waits for the fade before it settles. */
const fade =
  "transition-opacity duration-150 data-[starting-style]:opacity-0 data-[ending-style]:opacity-0";

export interface OverlayOptions<
  M,
  Body extends View.Children<M>,
  Before extends View.Children<M>,
  After extends View.Children<M>,
> {
  /** Tells this overlay apart from the view's other kit dialogs. */
  readonly key: string;
  readonly open: boolean;
  readonly placement: OverlayPlacement;
  readonly title: string;
  readonly description?: string | undefined;
  readonly body: Body;
  /** Footer buttons before and after the close button. */
  readonly before?: Before;
  readonly close: ButtonStyle & { readonly label: string };
  readonly after?: After;
  /** Escape, a press outside, or the close button: the caller decides whether to close. */
  readonly onRequestClose: (reason: DialogDismissReason) => M;
  /** The open or close transition finished. */
  readonly onSettled?: ((open: boolean) => M | undefined) | undefined;
}

/**
 * Styles the `effect/ui/kit` Dialog as a centered modal or a right-hand drawer.
 * The kit owns focus, Escape, outside presses, scroll lock and return focus;
 * the caller owns `open`.
 */
export const Overlay = <
  M,
  Body extends View.Children<M>,
  Before extends View.Children<M> = [],
  After extends View.Children<M> = [],
>(
  h: Html.H<M>,
  options: OverlayOptions<M, Body, Before, After>,
) =>
  Dialog(h, {
    key: options.key,
    props: { open: options.open },
    onEmit: {
      RequestedOpen: () => undefined,
      RequestedClose: ({ reason }) => options.onRequestClose(reason),
      Settled: ({ open }) => options.onSettled?.(open),
    },
    // The portal is absent while the dialog is closed; `display: contents` keeps the
    // wrapper out of the caller's layout.
    view: (dialog) =>
      h.div
        .class("contents")
        .children(
          dialog
            .portal(h.div)
            ?.children(
              dialog.backdrop(h.div.class(cn("fixed inset-0 bg-black/50", fade))),
              dialog
                .popup(
                  h.div.class(
                    cn(
                      "flex flex-col gap-4 overflow-y-auto overscroll-contain border-border bg-card text-card-foreground",
                      panelPlacement[options.placement],
                      fade,
                    ),
                  ),
                )
                .children(
                  h.div
                    .class("border-b-2 border-border bg-primary px-4 py-3")
                    .children(
                      dialog.title(h.h2.class("font-head text-xl")).children(options.title),
                    ),
                  options.description !== undefined &&
                    dialog
                      .description(h.p.class("px-4 text-sm text-muted-foreground"))
                      .children(options.description),
                  h.div.class("grid gap-4 px-4").children(options.body),
                  h.div
                    .class("flex flex-wrap justify-end gap-3 px-4 pb-4")
                    .children(
                      options.before,
                      dialog
                        .close(h.button.attr("type", "button").class(buttonClass(options.close)))
                        .children(options.close.label),
                      options.after,
                    ),
                ),
            ),
        ),
  });
