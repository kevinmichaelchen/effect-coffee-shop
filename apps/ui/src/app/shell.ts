import { Layer, Schema } from "effect";
import { Component } from "effect/ui";
import { Html } from "effect/ui/html";
import { ToastProvider } from "effect/ui/kit";
import {
  toastClass,
  toastCloseClass,
  toastViewportClass,
} from "@effect-coffee-shop/ui-kit/components/toast";
import { AssistantWorker } from "#features/assistant/api/assistant-worker.ts";
import { Microphone } from "#features/assistant/api/microphone.ts";
import { CustomerConnection, StaffConnection } from "#features/coffee-shop/api/domain-clients.ts";
import { AppNoDeps } from "#app/app.ts";
import {
  AskAssistant,
  CustomerDomain,
  FetchMenu,
  FetchViewer,
  LoadLocalModel,
  RunPasskeyAuth,
  StaffDomain,
  TranscribeRecording,
} from "#app/command.ts";
import { AppProps } from "#app/model.ts";
import { Tracing } from "#app/tracing.ts";

/**
 * The Domain Api clients, whose connections outlive any page, the Commands
 * built on them, and the tracer that exports their spans. The assistant's
 * worker and microphone slots are shared by the Commands and Subscriptions
 * that fill and read them.
 */
const AppLayer = Layer.mergeAll(
  FetchViewer.layer,
  FetchMenu.layer,
  RunPasskeyAuth.layer,
  CustomerDomain.layer.pipe(Layer.provide(CustomerConnection)),
  StaffDomain.layer.pipe(Layer.provide(StaffConnection)),
  LoadLocalModel.layer,
  AskAssistant.layer,
  TranscribeRecording.layer,
).pipe(
  Layer.provideMerge(Layer.mergeAll(AssistantWorker.layer, Microphone.layer)),
  Layer.provideMerge(Layer.mergeAll(CustomerConnection, StaffConnection)),
  Layer.provideMerge(Tracing),
);

const AppComponent = AppNoDeps.pipe(Component.provide(AppLayer));

const Shell = Html.component({
  name: "Shell",
  props: AppProps,
  model: Schema.Null,
  message: Schema.Never,
});

/**
 * The root: the toast stack around the app, so the app's updates can post
 * toasts to it. Toasts close on their own after 4 s.
 */
export const ShellComponent = Shell.make({
  init: () => null,
  update: ($) => $.model,
  view: (h) =>
    ToastProvider(h, {
      props: { limit: 3, timeout: 4000 },
      view: (toasts) =>
        h.div(
          AppComponent(h, { props: { route: h.props.route, theme: h.props.theme } }),
          toasts.viewport(h.div.class(toastViewportClass)).children(
            toasts.toasts.map((toast) =>
              toasts.root({ element: h.div.class(toastClass), toast }).children(
                toasts.title({ element: h.span, toast }).children(toast.title),
                toasts
                  .close({
                    element: h.button.attr("aria-label", "Dismiss").class(toastCloseClass),
                    toast,
                  })
                  .children("×"),
              ),
            ),
          ),
        ),
    }),
});
