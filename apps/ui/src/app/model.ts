import { Option, Schema } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { ThemePreference } from "@effect-coffee-shop/ui-kit/components/theme";
import { AssistantState, initialAssistant } from "#features/assistant/lib/state.ts";
import { Viewer, anonymousViewer } from "#features/auth/lib/viewer.ts";
import {
  MenuItem,
  OrderDraft,
  OrderTicket,
  PlaceOrderRequest,
} from "#features/coffee-shop/lib/coffee-schemas.ts";
import { AppRoute } from "#app/route.ts";

export const AuthAction = Schema.Literals(["create-account", "sign-in", "sign-out"]);
export type AuthAction = typeof AuthAction.Type;

export const OrderActionName = Schema.Literals([
  "start-brewing",
  "mark-ready",
  "pick-up",
  "cancel",
]);
export type OrderActionName = typeof OrderActionName.Type;

const CopyState = Schema.Literals(["idle", "copied", "failed"]);

/**
 * The remote reads the page shows, each with its own load and failure state.
 * A failed refresh keeps the last success beside its error.
 */
const ViewerData = AsyncResult.Schema({ success: Viewer, error: Schema.String });
const MenuData = AsyncResult.Schema({ success: Schema.Array(MenuItem), error: Schema.String });
const OrdersData = AsyncResult.Schema({ success: Schema.Array(OrderTicket), error: Schema.String });

/** A ticket being placed, with the ids an uncertain send must be retried with. */
const PendingOrder = Schema.Struct({
  /** Absent until `StartOrder` has made it. */
  orderId: Schema.Option(Schema.String),
  /** The id the failed send reported; a first send lets the client make one. */
  commandId: Schema.Option(Schema.String),
  request: PlaceOrderRequest,
});

/**
 * The staff action sent last, kept while its outcome is unknown: its retry
 * repeats the same command instead of moving the ticket twice. The command id
 * is the one the failed send reported; a first send lets the client make one.
 */
const OrderActionAttempt = Schema.Struct({
  commandId: Schema.Option(Schema.String),
  orderId: Schema.String,
  action: OrderActionName,
});
export type OrderActionAttempt = typeof OrderActionAttempt.Type;

export const Model = Schema.Struct({
  route: AppRoute,
  theme: ThemePreference,
  viewer: ViewerData,
  displayName: Schema.String,
  pendingAuth: Schema.Option(AuthAction),
  authError: Schema.Option(Schema.String),
  menu: MenuData,
  orders: OrdersData,
  draft: Schema.Option(OrderDraft),
  isPlacingOrder: Schema.Boolean,
  pendingOrder: Schema.Option(PendingOrder),
  receipt: Schema.Option(OrderTicket),
  receiptOpen: Schema.Boolean,
  selectedOrderId: Schema.Option(Schema.String),
  pendingOrderId: Schema.Option(Schema.String),
  orderActionAttempt: Schema.Option(OrderActionAttempt),
  detailsOpen: Schema.Boolean,
  detailsError: Schema.Option(Schema.String),
  copyState: CopyState,
  menuOpen: Schema.Boolean,
  assistant: AssistantState,
});
export type Model = typeof Model.Type;

/** Who the page acts for: the last read account, or the visitor until one arrives. */
export const viewerOf = (model: Model): Viewer =>
  AsyncResult.getOrElse(model.viewer, () => anonymousViewer);

/** What the page can render of the menu: the last read, or nothing yet. */
export const menuOf = (model: Model): readonly MenuItem[] =>
  AsyncResult.getOrElse(model.menu, () => []);

/** The tickets the current feed last sent; a failed refresh keeps them on screen. */
export const ordersOf = (model: Model): readonly OrderTicket[] =>
  AsyncResult.getOrElse(model.orders, () => []);

/** Every read the page could not complete, for its warning banner. */
export const readErrors = (model: Model): ReadonlyArray<string> =>
  [
    AsyncResult.error(model.viewer),
    AsyncResult.error(model.menu),
    AsyncResult.error(model.orders),
  ].flatMap((error) => (Option.isSome(error) ? [error.value] : []));

/** What the page mounts with: the route it opened on and the stored theme. */
export const AppProps = Schema.Struct({ route: AppRoute, theme: ThemePreference });

/** The page as it first renders: nothing read yet, the route and theme from the props. */
export const initialModel = (props: typeof AppProps.Type): Model => ({
  route: props.route,
  theme: props.theme,
  viewer: AsyncResult.initial(),
  displayName: "",
  pendingAuth: Option.none(),
  authError: Option.none(),
  menu: AsyncResult.initial(),
  orders: AsyncResult.initial(),
  draft: Option.none(),
  isPlacingOrder: false,
  pendingOrder: Option.none(),
  receipt: Option.none(),
  receiptOpen: false,
  selectedOrderId: Option.none(),
  pendingOrderId: Option.none(),
  orderActionAttempt: Option.none(),
  detailsOpen: false,
  detailsError: Option.none(),
  copyState: "idle",
  menuOpen: false,
  assistant: initialAssistant,
});
