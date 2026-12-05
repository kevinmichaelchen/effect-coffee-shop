import { Match, Option, Predicate } from "effect";
import { Alert } from "@effect-coffee-shop/ui-kit/components/alert";
import { Button } from "@effect-coffee-shop/ui-kit/components/button";
import { Card, CardContent, CardTitleHeader } from "@effect-coffee-shop/ui-kit/components/card";
import { TextField } from "@effect-coffee-shop/ui-kit/components/field";
import { Progress } from "@effect-coffee-shop/ui-kit/components/progress";
import { Text } from "@effect-coffee-shop/ui-kit/components/text";
import type { AssistantState, LocalModelStatus } from "#features/assistant/lib/state.ts";
import type { AssistantTurn } from "#features/assistant/lib/tools.ts";
import { getOrderActions } from "#features/coffee-shop/lib/coffee.ts";
import { getOrderTitle } from "#features/coffee-shop/lib/order-display.ts";
import { Message } from "#app/message.ts";
import { ordersOf, type Model } from "#app/model.ts";
import type { H } from "#app/view/shared.ts";

const megabytes = (bytes: number): string => `${Math.round(bytes / 1_000_000).toLocaleString()} MB`;

/** A download bar, or a note while the model compiles after the download. */
const LoadingBar = (h: H, label: string, loaded: number, total: number) => {
  const isDownloading = total > 0 && loaded < total;
  return h.div
    .class("grid gap-2")
    .attr("aria-live", "polite")
    .children(
      Text(h, "text-sm text-muted-foreground").children(
        isDownloading
          ? `Downloading ${label}: ${megabytes(loaded)} of ${megabytes(total)}`
          : `Preparing ${label} on your GPU…`,
      ),
      Progress(h, total > 0 ? (loaded / total) * 100 : 0),
    );
};

const TurnOn = (h: H) =>
  h.div
    .class("grid gap-3")
    .children(
      Text(h, "text-sm text-muted-foreground").children(
        "Runs Liquid AI's LFM3-1.7B in this tab with WebGPU. The first start downloads about 1.1 GB, which your browser keeps for next time. Nothing you type leaves this device.",
      ),
      h.div(Button(h).on("click", Message.ClickedEnableAssistant()).children("Turn on local AI")),
    );

const Failed = (h: H, message: string, retry: Message) =>
  h.div
    .class("grid gap-3")
    .children(
      Alert(h, { status: "error", title: "Local AI stopped" }).children(message),
      h.div(Button(h, { variant: "outline" }).on("click", retry).children("Try again")),
    );

const placeholderFor = (model: Model): string =>
  Predicate.isTagged(model.route, "Staff")
    ? "Try: mark Ada's latte ready"
    : "Try: a large oat latte with an extra shot";

const VoiceControl = (h: H, assistant: AssistantState) =>
  Match.value(assistant.voice).pipe(
    Match.tag("Off", () =>
      Button(h, { variant: "outline" })
        .on("click", Message.ClickedEnableVoice())
        .children("Add voice (≈1.9 GB)"),
    ),
    Match.tag("Ready", () =>
      Match.value(assistant.recording).pipe(
        Match.when("recording", () =>
          Button(h, { variant: "secondary" })
            .on("click", Message.ClickedStopRecording())
            .children("● Stop"),
        ),
        Match.when("acquiring", () =>
          Button(h, { variant: "outline" })
            .on("click", Message.ClickedStopRecording())
            .children("Starting mic… cancel"),
        ),
        Match.when("transcribing", () =>
          Button(h, { disabled: true, variant: "outline" }).children("Listening…"),
        ),
        Match.orElse(() =>
          Button(h, { disabled: assistant.isThinking, variant: "outline" })
            .on("click", Message.ClickedStartRecording())
            .children("🎙 Speak"),
        ),
      ),
    ),
    Match.orElse(() => undefined),
  );

const PromptForm = (h: H, model: Model) => {
  const { assistant } = model;
  const isBusy = assistant.isThinking || assistant.recording !== "idle";
  return h.form
    .class("flex flex-wrap items-end gap-3")
    .on("submit", Message.SubmittedAssistantPrompt())
    .children(
      h.div.class("min-w-0 flex-1").children(
        TextField(h, {
          id: "assistant-prompt",
          label: "Ask the assistant",
          value: assistant.prompt,
          placeholder: placeholderFor(model),
          disabled: isBusy,
          autocomplete: "off",
          onInput: (value) => Message.ChangedAssistantPrompt({ value }),
        }),
      ),
      Button(h, {
        type: "submit",
        disabled: isBusy || assistant.prompt.trim().length === 0,
      }).children(assistant.isThinking ? "Thinking…" : "Ask"),
      VoiceControl(h, assistant),
    );
};

/** Voice loads after text, so its progress and failures show under the prompt. */
const VoiceStatus = (h: H, status: LocalModelStatus) =>
  Match.value(status).pipe(
    Match.tag("Loading", ({ loaded, total }) => LoadingBar(h, "LFM3-Audio-2B", loaded, total)),
    Match.tag("Failed", ({ message }) => Failed(h, message, Message.ClickedEnableVoice())),
    Match.orElse(() => undefined),
  );

const actionLabel = (model: Model, orderId: string, action: string): string =>
  Option.fromNullishOr(ordersOf(model).find((order) => order.id === orderId)).pipe(
    Option.map((order) => {
      const option = getOrderActions(order.status).find((entry) => entry.action === action);
      return `${option?.label ?? action}: ${order.customerName}'s ${getOrderTitle(order)}`;
    }),
    Option.getOrElse(() => action),
  );

const Dismiss = (h: H) =>
  Button(h, { size: "sm", variant: "ghost" })
    .key("dismiss")
    .on("click", Message.ClickedDismissAssistantTurn())
    .children("Dismiss");

const TurnView = (h: H, model: Model, turn: AssistantTurn) => {
  const said = (fallback: string) => (turn.text.length > 0 ? turn.text : fallback);
  const [message, action] = Match.value(turn).pipe(
    Match.tag("Replied", ({ text: reply }) => [reply, undefined] as const),
    Match.tag(
      "UpdatedDraft",
      () =>
        [
          said("Updated your draft. Check it below, then place the order."),
          Option.isSome(model.assistant.undo)
            ? Button(h, { size: "sm", variant: "outline" })
                .key("undo")
                .on("click", Message.ClickedUndoAssistantEdit())
                .children("Undo")
            : undefined,
        ] as const,
    ),
    Match.tag(
      "ProposedPlaceOrder",
      () =>
        [
          said("Ready to send this draft to the baristas?"),
          Button(h, { size: "sm" })
            .key("place")
            .on("click", Message.ClickedSendOrder())
            .children("Place order"),
        ] as const,
    ),
    Match.tag(
      "ProposedOrderAction",
      ({ orderId, action }) =>
        [
          said("Here's the next step for that ticket."),
          Button(h, { size: "sm" })
            .key("act")
            .on("click", Message.ClickedOrderAction({ orderId, action }))
            .children(actionLabel(model, orderId, action)),
        ] as const,
    ),
    Match.exhaustive,
  );
  return h.div
    .class("grid gap-3 rounded border-2 border-border bg-background p-3")
    .attr("aria-live", "polite")
    .children(
      Text(h).children(message),
      h.div.class("flex flex-wrap gap-2").children(action, Dismiss(h)),
    );
};

const ReadyBody = (h: H, model: Model) => {
  const { assistant } = model;
  return h.div
    .class("grid gap-3")
    .children(
      PromptForm(h, model),
      VoiceStatus(h, assistant.voice),
      Option.isSome(assistant.heard) &&
        Text(h, "text-sm text-muted-foreground").children(`Heard: “${assistant.heard.value}”`),
      Option.isSome(assistant.error) &&
        Alert(h, { status: "warning", title: "Try again" }).children(assistant.error.value),
      Option.isSome(assistant.turn) && TurnView(h, model, assistant.turn.value),
    );
};

/** The on-device assistant: off, loading, ready for typed or spoken requests, or failed. */
export const AssistantCard = (h: H, model: Model) => {
  const body = Match.value(model.assistant.text).pipe(
    Match.tag("Off", () => TurnOn(h)),
    Match.tag("Loading", ({ loaded, total }) => LoadingBar(h, "LFM3-1.7B", loaded, total)),
    Match.tag("Failed", ({ message }) => Failed(h, message, Message.ClickedEnableAssistant())),
    Match.tag("Ready", () => ReadyBody(h, model)),
    Match.exhaustive,
  );
  return Card(h, { className: "w-full" }).children(
    CardTitleHeader(
      h,
      "Local AI",
      Predicate.isTagged(model.route, "Staff")
        ? "Move tickets along by asking. Every change waits for your tap."
        : "Describe your drink and the assistant fills in the order. Sending it waits for your tap.",
    ),
    CardContent(h).children(body),
  );
};
