import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";
import { Message } from "#app/message.ts";
import { AppProps, initialModel, Model } from "#app/model.ts";
import { subscriptions } from "#app/subscription.ts";
import { bootCommands, update } from "#app/update.ts";
import { head, view } from "#app/view/root.ts";

const App = Html.component({ name: "App", props: AppProps, model: Model, message: Message });

/**
 * The whole app with no Layers: stories and scenes drive it directly. Its
 * update functions return plain `{ model, commands, toast }` values; this
 * turns them into one Effect UI step, and the toast into a request to the
 * Shell's ToastProvider.
 */
export const AppNoDeps = App.make({
  init: ($) => $.set(initialModel($.props)).run(...bootCommands($.props.route)),
  update: ($, message) => {
    const result = update($.model, message);
    const step = $.set(result.model).run(...(result.commands ?? []));
    return result.toast === undefined
      ? step
      : step.send(ToastProvider, {
          // oxlint-disable-next-line anti-slop-effect/no-manual-tagged-construction -- effect/ui/kit keeps ToastProvider's message schema private; senders post the plain value.
          _tag: "RequestedAdd",
          toast: {
            // One toast per outcome: the same outcome again restarts its timer.
            id: `${result.toast.kind}:${result.toast.message}`,
            title: result.toast.message,
            type: result.toast.kind,
            priority: result.toast.kind === "error" ? "high" : "low",
          },
        });
  },
  subscriptions: ({ model }) => subscriptions(model),
  head: ({ model }) => head(model),
  view: (h, model) => view(h, model),
});
