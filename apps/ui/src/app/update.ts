import { Equal, Option, Predicate, Schema } from "effect";
import type { Command, Component } from "effect/ui";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { toggledTheme } from "@effect-coffee-shop/ui-kit/components/theme";
import { anonymousViewer } from "#features/auth/lib/viewer.ts";
import { DrinkSize, Milk, Temperature } from "#features/coffee-shop/lib/coffee-schemas.ts";
import { toPlaceOrderRequest } from "#features/coffee-shop/lib/coffee.ts";
import { getOrderTitle } from "#features/coffee-shop/lib/order-display.ts";
import type { OrderDraft, OrderTicket } from "#features/coffee-shop/lib/coffee.ts";
import {
  ApplyTheme,
  type AskAssistant,
  CopyUserId,
  FetchMenu,
  FetchViewer,
  type LoadLocalModel,
  loadMcpAuthorize,
  placeOrder,
  runOrderAction,
  RunPasskeyAuth,
  ScrollToOrders,
  StartOrder,
  type TranscribeRecording,
} from "#app/command.ts";
import {
  abandonInteraction,
  enableAssistant,
  enableVoice,
  receiveCrash,
  receiveLoaded,
  receiveLoadFailed,
  receiveMicrophone,
  receiveProgress,
  receiveRecordingFailed,
  receiveTranscript,
  receiveTranscriptFailed,
  receiveTurn,
  receiveTurnFailed,
  receiveWebGpu,
  receiveWorkerStarted,
  settleTurn,
  startRecording,
  stopRecording,
  submitPrompt,
  undoEdit,
  useUsual,
} from "#app/assistant.ts";
import { composerFor, selectDrink, toInt } from "#app/draft.ts";
import { feedFor, type Feed } from "#app/feed.ts";
import { Message } from "#app/message.ts";
import { menuOf, viewerOf, type AuthAction, type Model, type OrderActionName } from "#app/model.ts";
import type { AppRoute } from "#app/route.ts";

/** Every Command `update` issues, needing the services of the ones that run outside the framework. */
type AppCommand = Command.Command<
  Message | Component.Noop,
  Command.Requirements<
    | ReturnType<typeof FetchViewer.make>
    | ReturnType<typeof RunPasskeyAuth.make>
    | ReturnType<typeof FetchMenu.make>
    | ReturnType<typeof placeOrder>
    | ReturnType<typeof runOrderAction>
    | ReturnType<typeof loadMcpAuthorize>
    | ReturnType<typeof LoadLocalModel.make>
    | ReturnType<typeof AskAssistant.make>
    | ReturnType<typeof TranscribeRecording.make>
  >
>;

/** A toast the page shows for one outcome. */
interface Toast {
  readonly kind: "success" | "error";
  readonly message: string;
}

/**
 * What an update function returns: the next Model, the Commands to run, and
 * at most one toast. The component turns it into an Effect UI step.
 */
export interface Return {
  readonly model: Model;
  readonly commands?: ReadonlyArray<AppCommand>;
  readonly toast?: Toast;
}

const withCommands = (result: Return, ...commands: ReadonlyArray<AppCommand>): Return => ({
  ...result,
  commands: [...(result.commands ?? []), ...commands],
});

const withToast = (result: Return, kind: Toast["kind"], message: string): Return => ({
  ...result,
  toast: { kind, message },
});

// SESSION

const userIdOf = (model: Model): Option.Option<string> => {
  const viewer = viewerOf(model);
  return viewer.kind === "anonymous" ? Option.none() : Option.some(viewer.userId);
};

const wantsMenu = (model: Model): boolean =>
  (Predicate.isTagged(model.route, "Shop") || Predicate.isTagged(model.route, "McpLogin")) &&
  menuOf(model).length === 0;

const withMenuFetch = (result: Return): Return =>
  wantsMenu(result.model) ? withCommands(result, FetchMenu.make()) : result;

/** Orders survive only a move that keeps the same account watching the same feed. */
const keepsOrders = (before: Model, after: Model): boolean =>
  Equal.equals(userIdOf(before), userIdOf(after)) &&
  Equal.equals(feedFor(viewerOf(before), before.route), feedFor(viewerOf(after), after.route));

/** A feed message counts only for the account and feed the page shows now. */
const isCurrentFeed = (model: Model, feed: Feed, userId: string): boolean =>
  Option.contains(feedFor(viewerOf(model), model.route), feed) &&
  Option.contains(userIdOf(model), userId);

/** Stores the feed's snapshot; an open drawer whose ticket disappeared closes. */
const applyOrders = (model: Model, orders: readonly OrderTicket[]): Model => {
  const next: Model = { ...model, orders: AsyncResult.success(orders) };
  const vanished = Option.exists(
    next.selectedOrderId,
    (id) => !orders.some((order) => order.id === id),
  );
  return vanished ? { ...next, detailsOpen: false, detailsError: Option.none() } : next;
};

const withoutOrders = (model: Model): Model => ({
  ...model,
  orders: AsyncResult.success([]),
  selectedOrderId: Option.none(),
  detailsOpen: false,
});

/** Leaving an account behind: its pending action, copy feedback and orders go with it. */
const withoutAccountState = (model: Model): Model => ({
  ...withoutOrders(abandonInteraction(model)),
  isPlacingOrder: false,
  pendingOrder: Option.none(),
  pendingOrderId: Option.none(),
  orderActionAttempt: Option.none(),
  detailsError: Option.none(),
  copyState: "idle",
});

/**
 * A route change dismisses the overlays of the page being left. Their
 * dialogs leave with that page, so nothing settles them: clear them here.
 */
const withoutOverlays = (model: Model): Model => ({
  ...model,
  menuOpen: false,
  receiptOpen: false,
  receipt: Option.none(),
  detailsOpen: false,
  selectedOrderId: Option.none(),
  detailsError: Option.none(),
});

/** Signed-in visitors on the MCP login page continue straight to authorization. */
const continueMcp = (result: Return): Return =>
  Predicate.isTagged(result.model.route, "McpLogin") && viewerOf(result.model).kind !== "anonymous"
    ? withCommands(result, loadMcpAuthorize())
    : result;

// COMPOSER

const editDraft = (model: Model, change: (draft: OrderDraft) => OrderDraft): Model =>
  Option.match(composerFor(menuOf(model), model.draft), {
    onNone: () => model,
    onSome: ({ draft }) => ({ ...model, draft: Option.some(change(draft)) }),
  });

const decodedOr = <A, I>(schema: Schema.Codec<A, I>, value: string, fallback: A): A =>
  Option.getOrElse(Schema.decodeUnknownOption(schema)(value), () => fallback);

// AUTH

const startAuth = (model: Model, action: AuthAction): Return =>
  action === "create-account" && model.displayName.trim().length === 0
    ? {
        model: {
          ...model,
          authError: Option.some("Enter the name you want printed on your orders."),
        },
      }
    : {
        model: { ...model, pendingAuth: Option.some(action), authError: Option.none() },
        commands: [RunPasskeyAuth.make({ action, displayName: model.displayName.trim() })],
      };

const afterAuth = (model: Model, action: AuthAction): Return => {
  // Signing out drops the viewer at once, so the open feed closes before it can refill orders.
  const signedOut: Model =
    action === "sign-out" ? { ...model, viewer: AsyncResult.success(anonymousViewer) } : model;
  const cleared: Model = { ...withoutAccountState(signedOut), pendingAuth: Option.none() };
  return action !== "sign-out" && Predicate.isTagged(cleared.route, "McpLogin")
    ? { model: cleared, commands: [loadMcpAuthorize()] }
    : { model: cleared, commands: [FetchViewer.make()] };
};

/** Only the customer who placed it, still on the customer page, gets the receipt. */
const receiveOrderPlaced = (model: Model, order: OrderTicket): Return =>
  !Predicate.isTagged(model.route, "Shop") || !Option.contains(userIdOf(model), order.ownerUserId)
    ? { model: { ...model, isPlacingOrder: false } }
    : {
        model: {
          ...model,
          isPlacingOrder: false,
          draft: Option.none(),
          receipt: Option.some(order),
          receiptOpen: true,
        },
        toast: { kind: "success", message: `Ticket ${order.id} queued for your account.` },
      };

/** A modal drawer hides the toast region, so the failure also shows inside that ticket's drawer. */
const receiveOrderActionFailed = (
  model: Model,
  commandId: string,
  message: string,
  retryable: boolean,
): Return => ({
  model: {
    ...model,
    pendingOrderId: Option.none(),
    // A refusal is final; an unknown outcome keeps its command id for the retry.
    orderActionAttempt: retryable
      ? Option.map(model.orderActionAttempt, (attempt) => ({
          ...attempt,
          commandId: Option.some(commandId),
        }))
      : Option.none(),
    detailsError: Option.filter(
      Option.map(model.selectedOrderId, () => message),
      () => Equal.equals(model.selectedOrderId, model.pendingOrderId),
    ),
  },
  toast: { kind: "error", message },
});

/**
 * Sends the draft as a new ticket. An attempt whose outcome was unknown is
 * sent again with its own ids, so the write cannot land twice; a draft that
 * changed since starts a new ticket.
 */
const sendOrder = (model: Model): Return =>
  Option.match(composerFor(menuOf(model), model.draft), {
    onNone: () => ({ model }),
    onSome: ({ draft }) => {
      const request = toPlaceOrderRequest(draft);
      const retry = Option.filter(model.pendingOrder, (pending) =>
        Equal.equals(pending.request, request),
      );
      return Option.match(retry, {
        onSome: (pending) =>
          Option.match(pending.orderId, {
            // StartOrder has not answered yet, so there is no ticket to address.
            onNone: () => ({ model }),
            onSome: (orderId) => ({
              model: settleTurn({ ...model, isPlacingOrder: true }),
              commands: [placeOrder({ orderId, commandId: pending.commandId, request })],
            }),
          }),
        onNone: () => ({
          model: settleTurn({
            ...model,
            isPlacingOrder: true,
            pendingOrder: Option.some({
              orderId: Option.none(),
              commandId: Option.none(),
              request,
            }),
          }),
          commands: [StartOrder.make()],
        }),
      });
    },
  });

/**
 * Runs one staff action. A retry of an action whose outcome was unknown goes
 * out with the same command id, so the ticket moves once.
 */
const runAction = (model: Model, orderId: string, action: OrderActionName): Return => {
  const retry = Option.filter(
    model.orderActionAttempt,
    (attempt) => attempt.orderId === orderId && attempt.action === action,
  );
  const attempt = Option.getOrElse(retry, () => ({
    commandId: Option.none<string>(),
    orderId,
    action,
  }));
  return {
    model: settleTurn({
      ...model,
      pendingOrderId: Option.some(orderId),
      orderActionAttempt: Option.some(attempt),
      detailsError: Option.none(),
    }),
    commands: [runOrderAction(attempt)],
  };
};

// UPDATE

export const update = (model: Model, message: Message): Return =>
  Message.match(message, {
    ChangedRoute: ({ route }): Return => {
      const moved: Model = abandonInteraction({ ...model, route });
      const left = withoutOverlays(keepsOrders(model, moved) ? moved : withoutOrders(moved));
      return continueMcp(withMenuFetch({ model: left }));
    },

    ClickedToggleTheme: (): Return => {
      const theme = toggledTheme(model.theme);
      return { model: { ...model, theme }, commands: [ApplyTheme.make({ theme })] };
    },

    SucceededFetchViewer: ({ viewer }): Return => {
      const settled: Model = { ...model, viewer: AsyncResult.success(viewer) };
      const next = keepsOrders(model, settled) ? settled : withoutAccountState(settled);
      // Someone already signed in who lands on the MCP login page continues straight on.
      return Predicate.isTagged(next.route, "McpLogin") && viewer.kind !== "anonymous"
        ? { model: next, commands: [loadMcpAuthorize()] }
        : withMenuFetch({ model: next });
    },
    FailedFetchViewer: ({ message }): Return => ({
      model: { ...model, viewer: AsyncResult.fail(message) },
    }),

    ChangedDisplayName: ({ value }): Return => ({ model: { ...model, displayName: value } }),
    ClickedCreateAccount: () => startAuth(model, "create-account"),
    ClickedSignIn: () => startAuth(model, "sign-in"),
    ClickedSignOut: () => startAuth(model, "sign-out"),
    SucceededAuth: ({ action }) => afterAuth(model, action),
    FailedAuth: ({ message }): Return => ({
      model: { ...model, pendingAuth: Option.none(), authError: Option.some(message) },
    }),

    SucceededFetchMenu: ({ menu }): Return => ({
      model: { ...model, menu: AsyncResult.success(menu) },
    }),
    // A failed refresh keeps the last menu beside its error.
    FailedFetchMenu: ({ message }): Return => ({
      model: {
        ...model,
        menu: AsyncResult.failWithPrevious(message, { previous: Option.some(model.menu) }),
      },
    }),

    // A feed message counts only while the page still shows that feed.
    LoadedOrders: ({ feed, userId, orders }): Return => ({
      model: isCurrentFeed(model, feed, userId) ? applyOrders(model, orders) : model,
    }),
    FailedOrders: ({ feed, userId, message }): Return => ({
      model: isCurrentFeed(model, feed, userId)
        ? {
            ...model,
            orders: AsyncResult.failWithPrevious(message, { previous: Option.some(model.orders) }),
          }
        : model,
    }),

    ClickedSelectDrink: ({ drinkId }): Return => ({
      model: { ...model, draft: selectDrink(menuOf(model), model.draft, drinkId) },
    }),
    ChangedDrinkSize: ({ value }): Return => ({
      model: editDraft(model, (draft) => ({
        ...draft,
        size: decodedOr(DrinkSize, value, draft.size),
      })),
    }),
    ChangedMilk: ({ value }): Return => ({
      model: editDraft(model, (draft) => ({ ...draft, milk: decodedOr(Milk, value, draft.milk) })),
    }),
    ChangedTemperature: ({ value }): Return => ({
      model: editDraft(model, (draft) => ({
        ...draft,
        temperature: decodedOr(Temperature, value, draft.temperature),
      })),
    }),
    ChangedShots: ({ value }): Return => ({
      model: editDraft(model, (draft) => ({ ...draft, shots: toInt(value, 0) })),
    }),
    ChangedQuantity: ({ value }): Return => ({
      model: editDraft(model, (draft) => ({ ...draft, quantity: Math.max(toInt(value, 1), 1) })),
    }),
    ChangedNotes: ({ value }): Return => ({
      model: editDraft(model, (draft) => ({ ...draft, notes: value })),
    }),

    ClickedSendOrder: (): Return => (model.isPlacingOrder ? { model } : sendOrder(model)),
    StartedOrder: ({ orderId }): Return =>
      Option.match(
        Option.filter(model.pendingOrder, (pending) => Option.isNone(pending.orderId)),
        {
          onNone: () => ({ model }),
          onSome: (pending) => ({
            model: {
              ...model,
              pendingOrder: Option.some({ ...pending, orderId: Option.some(orderId) }),
            },
            commands: [placeOrder({ orderId, commandId: Option.none(), request: pending.request })],
          }),
        },
      ),
    SucceededPlaceOrder: ({ order }) =>
      receiveOrderPlaced({ ...model, pendingOrder: Option.none() }, order),
    FailedPlaceOrder: ({ commandId, message, retryable }): Return => ({
      model: {
        ...model,
        isPlacingOrder: false,
        // A refusal is final; an unknown outcome keeps its ids for the retry.
        pendingOrder: retryable
          ? Option.map(model.pendingOrder, (pending) => ({
              ...pending,
              commandId: Option.some(commandId),
            }))
          : Option.none(),
      },
      toast: { kind: "error", message },
    }),

    ClickedOpenMyOrders: (): Return => ({
      model: { ...model, receiptOpen: false },
      commands: [ScrollToOrders.make()],
    }),
    RequestedCloseReceipt: (): Return => ({ model: { ...model, receiptOpen: false } }),
    SettledReceipt: ({ open }): Return => ({
      model: open ? model : { ...model, receipt: Option.none() },
    }),

    ClickedInspectOrder: ({ orderId }): Return => ({
      model: {
        ...model,
        selectedOrderId: Option.some(orderId),
        detailsOpen: true,
        detailsError: Option.none(),
      },
    }),
    ClickedOrderAction: ({ orderId, action }): Return =>
      Option.isSome(model.pendingOrderId) ? { model } : runAction(model, orderId, action),
    SucceededOrderAction: ({ order }) =>
      withToast(
        {
          model: {
            ...model,
            pendingOrderId: Option.none(),
            orderActionAttempt: Option.none(),
            detailsError: Option.none(),
          },
        },
        "success",
        `${getOrderTitle(order)} moved to ${order.status}.`,
      ),
    FailedOrderAction: ({ commandId, message, retryable }) =>
      receiveOrderActionFailed(model, commandId, message, retryable),
    RequestedCloseDetails: (): Return => ({ model: { ...model, detailsOpen: false } }),
    SettledDetails: ({ open }): Return => ({
      model: open
        ? model
        : { ...model, selectedOrderId: Option.none(), detailsError: Option.none() },
    }),

    ClickedCopyUserId: (): Return => {
      const viewer = viewerOf(model);
      return viewer.kind === "anonymous"
        ? { model }
        : { model, commands: [CopyUserId.make({ userId: viewer.userId })] };
    },
    SucceededCopyUserId: (): Return => ({ model: { ...model, copyState: "copied" } }),
    FailedCopyUserId: (): Return => ({ model: { ...model, copyState: "failed" } }),

    ClickedOpenMenu: (): Return => ({ model: { ...model, menuOpen: true } }),
    RequestedCloseMenu: (): Return => ({ model: { ...model, menuOpen: false } }),
    // The router reports only a route change, so a link to the page already shown closes the drawer here.
    ClickedMenuLink: (): Return => ({ model: { ...model, menuOpen: false } }),

    ClickedEnableAssistant: () => enableAssistant(model),
    DetectedWebGpu: ({ isSupported }) => receiveWebGpu(model, isSupported),
    AcquiredAssistantWorker: () => receiveWorkerStarted(model),
    FailedAcquireAssistantWorker: ({ message }) => receiveLoadFailed(model, "text", message),
    CrashedAssistantWorker: ({ message }) => receiveCrash(model, message),
    ReportedModelProgress: ({ model: which, loaded, total }) =>
      receiveProgress(model, which, loaded, total),
    LoadedLocalModel: ({ model: which }) => receiveLoaded(model, which),
    FailedLoadLocalModel: ({ model: which, message }) => receiveLoadFailed(model, which, message),
    ClickedEnableVoice: () => enableVoice(model),
    ChangedAssistantPrompt: ({ value }): Return => ({
      model: { ...model, assistant: { ...model.assistant, prompt: value } },
    }),
    SubmittedAssistantPrompt: () => submitPrompt(model),
    ReceivedAssistantTurn: ({ requestId, turn }) => receiveTurn(model, requestId, turn),
    FailedAssistantTurn: ({ requestId, message }) => receiveTurnFailed(model, requestId, message),
    ClickedUndoAssistantEdit: () => undoEdit(model),
    ClickedDismissAssistantTurn: (): Return => ({ model: settleTurn(model) }),
    ClickedUseUsual: () => useUsual(model),
    ClickedStartRecording: () => startRecording(model),
    AcquiredMicrophone: () => receiveMicrophone(model),
    FailedAcquireMicrophone: ({ message }) => receiveRecordingFailed(model, message),
    ClickedStopRecording: () => stopRecording(model),
    ReceivedTranscript: ({ recordingId, text }) => receiveTranscript(model, recordingId, text),
    FailedTranscript: ({ recordingId, message }) =>
      receiveTranscriptFailed(model, recordingId, message),
  });

/** What the app asks for when it boots on a route. */
export const bootCommands = (route: AppRoute): ReadonlyArray<AppCommand> =>
  Predicate.isTagged(route, "NotFound") || Predicate.isTagged(route, "Staff")
    ? [FetchViewer.make()]
    : [FetchViewer.make(), FetchMenu.make()];
