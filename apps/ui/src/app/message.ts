import { Schema } from "effect";
import { UiSchema } from "effect/ui";
import { DialogDismissReason } from "effect/ui/kit";
import { LocalModel } from "#features/assistant/lib/protocol.ts";
import { AssistantTurn } from "#features/assistant/lib/tools.ts";
import { Viewer } from "#features/auth/lib/viewer.ts";
import { MenuItem, OrderTicket } from "#features/coffee-shop/lib/coffee-schemas.ts";
import { Feed } from "#app/feed.ts";
import { AuthAction, OrderActionName } from "#app/model.ts";
import { AppRoute } from "#app/route.ts";

export const Message = UiSchema.TaggedEnum({
  // Navigation
  ChangedRoute: { route: AppRoute },
  // Theme
  ClickedToggleTheme: {},
  // Viewer
  SucceededFetchViewer: { viewer: Viewer },
  FailedFetchViewer: { message: Schema.String },
  // Passkey auth
  ChangedDisplayName: { value: Schema.String },
  ClickedCreateAccount: {},
  ClickedSignIn: {},
  ClickedSignOut: {},
  SucceededAuth: { action: AuthAction },
  FailedAuth: { message: Schema.String },
  // Menu and orders
  SucceededFetchMenu: { menu: Schema.Array(MenuItem) },
  FailedFetchMenu: { message: Schema.String },
  LoadedOrders: { feed: Feed, userId: Schema.String, orders: Schema.Array(OrderTicket) },
  FailedOrders: { feed: Feed, userId: Schema.String, message: Schema.String },
  // Order composer
  ClickedSelectDrink: { drinkId: Schema.String },
  ChangedDrinkSize: { value: Schema.String },
  ChangedMilk: { value: Schema.String },
  ChangedTemperature: { value: Schema.String },
  ChangedShots: { value: Schema.String },
  ChangedQuantity: { value: Schema.String },
  ChangedNotes: { value: Schema.String },
  ClickedSendOrder: {},
  StartedOrder: { orderId: Schema.String },
  SucceededPlaceOrder: { order: OrderTicket },
  FailedPlaceOrder: { commandId: Schema.String, message: Schema.String, retryable: Schema.Boolean },
  // Receipt
  ClickedOpenMyOrders: {},
  RequestedCloseReceipt: { reason: DialogDismissReason },
  SettledReceipt: { open: Schema.Boolean },
  // Staff queue
  ClickedInspectOrder: { orderId: Schema.String },
  ClickedOrderAction: { orderId: Schema.String, action: OrderActionName },
  SucceededOrderAction: { order: OrderTicket },
  FailedOrderAction: {
    commandId: Schema.String,
    message: Schema.String,
    retryable: Schema.Boolean,
  },
  RequestedCloseDetails: { reason: DialogDismissReason },
  SettledDetails: { open: Schema.Boolean },
  // Session card
  ClickedCopyUserId: {},
  SucceededCopyUserId: {},
  FailedCopyUserId: {},
  // Mobile navigation drawer
  ClickedOpenMenu: {},
  RequestedCloseMenu: { reason: DialogDismissReason },
  ClickedMenuLink: {},
  // Local AI
  ClickedEnableAssistant: {},
  DetectedWebGpu: { isSupported: Schema.Boolean },
  AcquiredAssistantWorker: {},
  FailedAcquireAssistantWorker: { message: Schema.String },
  CrashedAssistantWorker: { message: Schema.String },
  ReportedModelProgress: { model: LocalModel, loaded: Schema.Finite, total: Schema.Finite },
  LoadedLocalModel: { model: LocalModel },
  FailedLoadLocalModel: { model: LocalModel, message: Schema.String },
  ClickedEnableVoice: {},
  ChangedAssistantPrompt: { value: Schema.String },
  SubmittedAssistantPrompt: {},
  ReceivedAssistantTurn: { requestId: Schema.Int, turn: AssistantTurn },
  FailedAssistantTurn: { requestId: Schema.Int, message: Schema.String },
  ClickedUndoAssistantEdit: {},
  ClickedDismissAssistantTurn: {},
  ClickedUseUsual: {},
  // Voice
  ClickedStartRecording: {},
  AcquiredMicrophone: {},
  FailedAcquireMicrophone: { message: Schema.String },
  ClickedStopRecording: {},
  ReceivedTranscript: { recordingId: Schema.Int, text: Schema.String },
  FailedTranscript: { recordingId: Schema.Int, message: Schema.String },
});
export type Message = typeof Message.Type;
