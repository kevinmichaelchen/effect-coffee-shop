import { CustomerApi } from "@effect-coffee-shop/coffee-domain/CustomerApi.api";
import type { CoffeeOrder } from "@effect-coffee-shop/coffee-domain/Order/CoffeeOrder";
import { makeOrderId, OrderId } from "@effect-coffee-shop/coffee-domain/Order/Order.id";
import { StaffApi } from "@effect-coffee-shop/coffee-domain/StaffApi.api";
import * as DomainEffectUI from "@alchemy.run/domain/EffectUI";
import { Effect, Match, Option, Schema } from "effect";
import { HttpClient } from "effect/http";
import { Command, Component, Router } from "effect/ui";
import { ThemePreference, applyTheme } from "@effect-coffee-shop/ui-kit/components/theme";
import {
  AssistantWorker,
  generateReply,
  loadModel,
  transcribeSamples,
} from "#features/assistant/api/assistant-worker.ts";
import { finishRecording, Microphone } from "#features/assistant/api/microphone.ts";
import { messagesFor } from "#features/assistant/lib/prompt.ts";
import { LocalModel } from "#features/assistant/lib/protocol.ts";
import {
  AssistantRequest,
  decodeTurn,
  toolDefinitions,
  toolsFor,
} from "#features/assistant/lib/tools.ts";
import { authClient } from "#features/auth/auth-client.ts";
import { fetchMenu, fetchViewer } from "#features/coffee-shop/api/coffee-api.ts";
import { toCoffeeOrder } from "#features/coffee-shop/api/order-mapping.ts";
import {
  describeOrderFailure,
  isRetryable,
  type OrderFailure,
  unreachableMessage,
} from "#features/coffee-shop/api/order-failures.ts";
import type { PlaceOrderRequest } from "#features/coffee-shop/lib/coffee-schemas.ts";
import { Message } from "#app/message.ts";
import { AuthAction, type OrderActionAttempt } from "#app/model.ts";
import { mcpAuthorizePath } from "#app/route.ts";

/** The customer Api as Effect UI Commands: each takes its input and, for a retry, its command id. */
export const CustomerDomain = DomainEffectUI.make(CustomerApi);

/** The staff Api as Effect UI Commands. */
export const StaffDomain = DomainEffectUI.make(StaffApi);

/**
 * Turns an Effect's typed failure (every failure carries a readable message)
 * and any defect into a failure Message, so a Command never fails.
 */
const recoverWith =
  <Failed>(onFailure: (fields: { readonly message: string }) => Failed) =>
  <Success, Failure extends { readonly message: string }, R>(
    effect: Effect.Effect<Success, Failure, R>,
  ): Effect.Effect<Success | Failed, never, R> =>
    effect.pipe(
      Effect.catch((error) => Effect.succeed(onFailure({ message: error.message }))),
      Effect.catchCause(() => Effect.succeed(onFailure({ message: unreachableMessage }))),
    );

// NAVIGATION

/** Leaves the app for the MCP authorize endpoint, which the server serves, not the router. */
export const loadMcpAuthorize = () =>
  Router.Load.make({ href: mcpAuthorizePath }).pipe(Command.asNoop);

// THEME

export const ApplyTheme = Command.make(
  "ApplyTheme",
  { args: { theme: ThemePreference } },
  ({ theme }) =>
    Effect.sync(() => {
      applyTheme(theme);
      return Component.noop;
    }),
);

// VIEWER AND PASSKEY AUTH

export class FetchViewer extends Command.Service<FetchViewer>()("FetchViewer", {
  success: Message,
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      HttpClient.HttpClient,
      (client) => () =>
        fetchViewer.pipe(
          Effect.map((viewer) => Message.SucceededFetchViewer({ viewer })),
          recoverWith(Message.FailedFetchViewer),
          Effect.provideService(HttpClient.HttpClient, client),
        ),
    ),
  );
}

export class RunPasskeyAuth extends Command.Service<RunPasskeyAuth>()("RunPasskeyAuth", {
  args: { action: AuthAction, displayName: Schema.String },
  success: Message,
}) {
  static readonly layer = this.toLayer(({ action, displayName }) =>
    Effect.promise(async () =>
      Match.value(action).pipe(
        Match.when("create-account", async () => authClient.register(displayName)),
        Match.when("sign-in", async () => authClient.signIn()),
        Match.when("sign-out", async () => authClient.signOut()),
        Match.exhaustive,
      ),
    ).pipe(
      Effect.map((result) =>
        result.ok
          ? Message.SucceededAuth({ action })
          : Message.FailedAuth({ message: result.message }),
      ),
    ),
  );
}

// MENU AND ORDERS

export class FetchMenu extends Command.Service<FetchMenu>()("FetchMenu", { success: Message }) {
  // The typed client already retries transient failures and times each attempt out.
  static readonly layer = this.toLayer(
    Effect.map(
      HttpClient.HttpClient,
      (client) => () =>
        fetchMenu.pipe(
          Effect.map((menu) => Message.SucceededFetchMenu({ menu })),
          recoverWith(Message.FailedFetchMenu),
          Effect.provideService(HttpClient.HttpClient, client),
        ),
    ),
  );
}

/**
 * Opens a new ticket. Its id comes from the clock and randomness, so a Command
 * makes it; `update` then places the order under it, and a retry of an
 * uncertain send reuses it.
 */
export const StartOrder = Command.make("StartOrder", {}, () =>
  makeOrderId.pipe(Effect.map((orderId) => Message.StartedOrder({ orderId }))),
);

/**
 * Places the ticket `StartOrder` opened. A retry passes the command id the
 * uncertain send reported, so the order lands once.
 */
export const placeOrder = (args: {
  readonly orderId: string;
  readonly commandId: Option.Option<string>;
  readonly request: PlaceOrderRequest;
}) =>
  CustomerDomain.PlaceOrder.make({
    input: { ...args.request, orderId: OrderId.make(args.orderId) },
    commandId: Option.getOrUndefined(args.commandId),
  }).pipe(
    Command.match({
      onSuccess: ({ reply }) => Message.SucceededPlaceOrder({ order: toCoffeeOrder(reply.order) }),
      onFailure: (failure) =>
        Message.FailedPlaceOrder({
          commandId: failure.commandId,
          message: describeOrderFailure(failure),
          retryable: isRetryable(failure),
        }),
    }),
  );

const orderActionResult = Command.match({
  onSuccess: ({ reply }: { readonly reply: { readonly order: CoffeeOrder } }) =>
    Message.SucceededOrderAction({ order: toCoffeeOrder(reply.order) }),
  onFailure: (failure: OrderFailure) =>
    Message.FailedOrderAction({
      commandId: failure.commandId,
      message: describeOrderFailure(failure),
      retryable: isRetryable(failure),
    }),
});

/**
 * Moves one ticket along the line. A retry passes the command id the
 * uncertain send reported, so the ticket moves once.
 */
export const runOrderAction = (attempt: OrderActionAttempt) => {
  const args = {
    input: { orderId: OrderId.make(attempt.orderId) },
    commandId: Option.getOrUndefined(attempt.commandId),
  };
  switch (attempt.action) {
    case "start-brewing":
      return StaffDomain.StartBrewing.make(args).pipe(orderActionResult);
    case "mark-ready":
      return StaffDomain.MarkReady.make(args).pipe(orderActionResult);
    case "pick-up":
      return StaffDomain.PickUpOrder.make(args).pipe(orderActionResult);
    case "cancel":
      return StaffDomain.CancelOrder.make(args).pipe(orderActionResult);
  }
};

// PAGE

export const ScrollToOrders = Command.make("ScrollToOrders", {}, () =>
  // Wait a beat so the closing dialog has released its scroll lock first.
  Effect.sleep("100 millis").pipe(
    Effect.map(() => {
      document.getElementById("my-orders")?.scrollIntoView({ behavior: "smooth", block: "start" });
      return Component.noop;
    }),
  ),
);

export const CopyUserId = Command.make(
  "CopyUserId",
  { args: { userId: Schema.String } },
  ({ userId }) =>
    Effect.promise(async () => navigator.clipboard.writeText(userId)).pipe(
      Effect.as(Message.SucceededCopyUserId()),
      Effect.catchCause(() => Effect.succeed(Message.FailedCopyUserId())),
    ),
);

// LOCAL AI

export const DetectWebGpu = Command.make("DetectWebGpu", {}, () =>
  // lib.dom declares `navigator.gpu` unconditionally, but browsers without WebGPU
  // (or outside a secure context) leave it undefined, so read it as an Option.
  Effect.suspend(() =>
    Option.fromNullishOr(navigator.gpu).pipe(
      Option.match({
        onNone: () => Effect.succeed(false),
        onSome: (gpu) => Effect.promise(async () => (await gpu.requestAdapter()) !== null),
      }),
    ),
  ).pipe(Effect.map((isSupported) => Message.DetectedWebGpu({ isSupported }))),
);

export class LoadLocalModel extends Command.Service<LoadLocalModel>()("LoadLocalModel", {
  args: { model: LocalModel },
  success: Message,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const worker = yield* AssistantWorker;
      return ({ model }) =>
        loadModel(worker, model).pipe(
          Effect.as(Message.LoadedLocalModel({ model })),
          recoverWith(({ message }) => Message.FailedLoadLocalModel({ model, message })),
        );
    }),
  );
}

export class AskAssistant extends Command.Service<AskAssistant>()("AskAssistant", {
  args: { requestId: Schema.Int, request: AssistantRequest },
  success: Message,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const worker = yield* AssistantWorker;
      return ({ requestId, request }) => {
        const tools = toolsFor(request);
        return generateReply(worker, messagesFor(request), toolDefinitions(tools)).pipe(
          Effect.map((output) =>
            Message.ReceivedAssistantTurn({
              requestId,
              turn: decodeTurn(request.page, tools, output),
            }),
          ),
          recoverWith(({ message }) => Message.FailedAssistantTurn({ requestId, message })),
        );
      };
    }),
  );
}

export class TranscribeRecording extends Command.Service<TranscribeRecording>()(
  "TranscribeRecording",
  { args: { recordingId: Schema.Int }, success: Message },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const worker = yield* AssistantWorker;
      const microphone = yield* Microphone;
      return ({ recordingId }) =>
        finishRecording(microphone).pipe(
          Effect.flatMap((samples) => transcribeSamples(worker, samples)),
          Effect.map((text) => Message.ReceivedTranscript({ recordingId, text })),
          recoverWith(({ message }) => Message.FailedTranscript({ recordingId, message })),
        );
    }),
  );
}
