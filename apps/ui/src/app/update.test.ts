import { DrinkNotFound } from "@effect-coffee-shop/coffee-domain/Menu/DrinkNotFound.rejection";
import { StaffOnly } from "@effect-coffee-shop/coffee-domain/StaffOnly.rejection";
import { CoffeeOrder } from "@effect-coffee-shop/coffee-domain/Order/CoffeeOrder";
import { Unauthorized } from "@effect-coffee-shop/coffee-domain/Session.middleware";
import { DateTime, Option, Schema } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { ToastProvider } from "effect/ui/kit";
import { Story } from "effect/ui/testing";
import { describe, expect, test } from "vitest";
import type { Viewer } from "#features/auth/lib/viewer.ts";
import type { OrderTicket } from "#features/coffee-shop/lib/coffee-schemas.ts";
import { toPlaceOrderRequest } from "#features/coffee-shop/lib/coffee.ts";
import { AppNoDeps } from "#app/app.ts";
import { initialModel } from "#app/model.ts";
import {
  ApplyTheme,
  FetchMenu,
  FetchViewer,
  loadMcpAuthorize,
  placeOrder,
  runOrderAction,
  RunPasskeyAuth,
  ScrollToOrders,
  StartOrder,
} from "#app/command.ts";
import { composerFor } from "#app/draft.ts";
import { type Feed, feedFor } from "#app/feed.ts";
import { Message } from "#app/message.ts";
import { type Model, menuOf, ordersOf, readErrors, viewerOf } from "#app/model.ts";
import { AppRoute } from "#app/route.ts";

const routeOf = (path: string) => Option.getOrThrow(AppRoute.parse(path));

/** The app as a page load on `path` starts it, in the light theme. */
const open = (path: string) => Story.start(AppNoDeps, { route: routeOf(path), theme: "light" });

const modelOn = (path: string): Model => initialModel({ route: routeOf(path), theme: "light" });

const customer = { kind: "customer", displayName: "Ada", userId: "user-1" } as const;
const staff = { kind: "staff", displayName: "Sam", userId: "user-2" } as const;

const customerFeed: Feed = { _tag: "CustomerOrders", customerId: "user-1" };
const staffFeed: Feed = { _tag: "OrderQueue" };

const latte = {
  id: "latte",
  name: "Latte",
  kind: "espresso",
  basePriceCents: 450,
  availableMilks: ["whole", "oat"],
  availableTemperatures: ["hot", "iced"],
  maxShots: 3,
} as const;

const ticket = {
  id: "order_01j9z3k6a0x8s5v2c4b7n1m3p6",
  customerName: "Ada",
  ownerUserId: "user-1",
  items: [],
  status: "pending",
  totalPriceCents: 450,
  createdAt: "2026-10-27T12:00:00.000Z",
} as const;

const ticketId = ticket.id;

/** An order in the domain's own shape, as its commands reply with it. */
const orderReply = (status: CoffeeOrder["status"]) =>
  Schema.decodeSync(CoffeeOrder)({
    id: ticketId,
    customerName: "Ada",
    ownerUserId: "user-1",
    items: [
      {
        drinkId: "latte",
        drinkName: "Latte",
        size: "medium",
        milk: "whole",
        temperature: "hot",
        shots: 1,
        quantity: 1,
        unitPrice: { currency: "USD", minorUnits: 518 },
        lineTotal: { currency: "USD", minorUnits: 518 },
      },
    ],
    status,
    totalPrice: { currency: "USD", minorUnits: 518 },
    createdAt: DateTime.makeUnsafe("2026-10-27T12:00:00.000Z"),
  });

/** A committed domain command, as the Effect UI adapter reports it. */
const committed = (commandId: string, order: CoffeeOrder, version: number) => ({
  commandId,
  reply: { order },
  receipt: { stream: `CoffeeShop/${ticketId}`, version },
  commits: [{ stream: `CoffeeShop/${ticketId}`, version }],
});

/** The request the app sends the Shell's ToastProvider. */
const toast = (kind: "success" | "error", message: string) =>
  ({
    _tag: "RequestedAdd",
    toast: {
      id: `${kind}:${message}`,
      title: message,
      type: kind,
      priority: kind === "error" ? "high" : "low",
    },
  }) as const;

const unreachable = "Unable to reach the coffee shop. Check your connection and try again.";

describe("routing", () => {
  test("the customer paths open the customer workspace", () => {
    expect(
      ["/", "/shop", "/control-room", "/coffee-shop"].map((path) => routeOf(path)._tag),
    ).toEqual(["Shop", "Shop", "Shop", "Shop"]);
  });

  test("an old customer path is redirected to /shop", () => {
    expect(
      ["/", "/control-room", "/coffee-shop"].map((path) =>
        Option.map(AppRoute.resolve(path), (resolved) => AppRoute.print(resolved.route)),
      ),
    ).toEqual([Option.some("/shop"), Option.some("/shop"), Option.some("/shop")]);
  });

  test("staff, MCP login and unknown paths", () => {
    expect(routeOf("/staff")._tag).toBe("Staff");
    expect(routeOf("/login/mcp")._tag).toBe("McpLogin");
    expect(routeOf("/nope")._tag).toBe("NotFound");
  });
});

describe("boot", () => {
  test("every page loads the viewer, and only the customer page the menu", () => {
    open("/shop").expectExact(FetchViewer, FetchMenu);
    open("/staff").expectExact(FetchViewer);
    open("/nope").expectExact(FetchViewer);
  });
});

describe("passkey auth", () => {
  test("signing in runs the ceremony, then loads the viewer and the menu", () => {
    const s = open("/shop")
      .given(modelOn("/shop"))
      .send(Message.ClickedSignIn())
      .expectExact(RunPasskeyAuth.make({ action: "sign-in", displayName: "" }))
      .resolve(RunPasskeyAuth, Message.SucceededAuth({ action: "sign-in" }))
      .expectExact(FetchViewer)
      .resolve(FetchViewer, Message.SucceededFetchViewer({ viewer: customer }))
      .expectExact(FetchMenu)
      .resolve(FetchMenu, Message.SucceededFetchMenu({ menu: [latte] }));
    expect(viewerOf(s.model)).toEqual(customer);
    expect(Option.isNone(s.model.pendingAuth)).toBe(true);
  });

  test("creating an account needs the name to print on orders", () => {
    const s = open("/shop")
      .given(modelOn("/shop"))
      .send(Message.ClickedCreateAccount())
      .expectNone();
    expect(s.model.authError).toEqual(
      Option.some("Enter the name you want printed on your orders."),
    );
    s.send(Message.ChangedDisplayName({ value: " Ada " }))
      .send(Message.ClickedCreateAccount())
      .expectExact(RunPasskeyAuth.make({ action: "create-account", displayName: "Ada" }));
  });

  test("a failed ceremony shows the message and unlocks the buttons", () => {
    const s = open("/shop")
      .given(modelOn("/shop"))
      .send(Message.ClickedSignIn())
      .resolve(RunPasskeyAuth, Message.FailedAuth({ message: "Cancelled" }));
    expect(s.model.authError).toEqual(Option.some("Cancelled"));
    expect(Option.isNone(s.model.pendingAuth)).toBe(true);
  });

  test("signing out drops the viewer at once, so a late feed message is ignored", () => {
    const s = open("/staff")
      .given({
        ...modelOn("/staff"),
        viewer: AsyncResult.success(staff),
        orders: AsyncResult.success([ticket]),
      })
      .send(Message.ClickedSignOut())
      .resolve(RunPasskeyAuth, Message.SucceededAuth({ action: "sign-out" }))
      .expectExact(FetchViewer);
    expect(viewerOf(s.model)).toEqual({ kind: "anonymous" });
    s.resolve(FetchViewer, Message.SucceededFetchViewer({ viewer: { kind: "anonymous" } })).send(
      Message.LoadedOrders({ feed: staffFeed, userId: "user-2", orders: [ticket] }),
    );
    expect(ordersOf(s.model)).toEqual([]);
  });
});

describe("customer orders", () => {
  const signedIn: Model = {
    ...modelOn("/shop"),
    viewer: AsyncResult.success(customer),
    menu: AsyncResult.success([latte]),
  };

  /** The draft the composer shows for the menu, as the app sends it. */
  const request = toPlaceOrderRequest(Option.getOrThrow(composerFor([latte], Option.none())).draft);

  /** The ticket placed for the first time, and again under the id its uncertain send reported. */
  const firstSend = placeOrder({ orderId: ticketId, commandId: Option.none(), request });
  const retry = (commandId: string) =>
    placeOrder({ orderId: ticketId, commandId: Option.some(commandId), request });

  /** The ticket as the components render it. */
  const placedTicket: OrderTicket = {
    id: ticketId,
    customerName: "Ada",
    ownerUserId: "user-1",
    items: [
      {
        drinkId: "latte",
        drinkName: "Latte",
        size: "medium",
        milk: "whole",
        temperature: "hot",
        shots: 1,
        quantity: 1,
        unitPriceCents: 518,
        lineTotalCents: 518,
      },
    ],
    status: "pending",
    totalPriceCents: 518,
    createdAt: "2026-10-27T12:00:00.000Z",
  };

  test("sending an order opens a ticket, then places it and shows the receipt", () => {
    const s = open("/shop")
      .given(signedIn)
      .send(Message.ClickedSendOrder())
      .expectExact(StartOrder);
    expect(s.model.isPlacingOrder).toBe(true);
    s.resolve(StartOrder, Message.StartedOrder({ orderId: ticketId }))
      .expectExact(firstSend)
      .resolve(firstSend, committed("command-1", orderReply("pending"), 1))
      .sent(ToastProvider, toast("success", `Ticket ${ticketId} queued for your account.`));
    expect(s.model.isPlacingOrder).toBe(false);
    expect(s.model.receipt).toEqual(Option.some(placedTicket));
    expect(s.model.receiptOpen).toBe(true);
    expect(Option.isNone(s.model.draft)).toBe(true);
  });

  test("the receipt clears once its dialog has finished closing", () => {
    const s = open("/shop")
      .given({ ...signedIn, receipt: Option.some(placedTicket), receiptOpen: true })
      .send(Message.RequestedCloseReceipt({ reason: "escape-key" }));
    expect(s.model.receiptOpen).toBe(false);
    expect(Option.isSome(s.model.receipt)).toBe(true);
    s.send(Message.SettledReceipt({ open: false }));
    expect(Option.isNone(s.model.receipt)).toBe(true);
  });

  test("opening my orders closes the receipt and scrolls to the tickets", () => {
    const s = open("/shop")
      .given({ ...signedIn, receipt: Option.some(placedTicket), receiptOpen: true })
      .send(Message.ClickedOpenMyOrders())
      .expectExact(ScrollToOrders);
    expect(s.model.receiptOpen).toBe(false);
  });

  test("a second click while sending is ignored", () => {
    open("/shop")
      .given({ ...signedIn, isPlacingOrder: true })
      .send(Message.ClickedSendOrder())
      .expectNone();
  });

  test("an uncertain outcome is retried with the same ticket and command id", () => {
    const s = open("/shop")
      .given(signedIn)
      .send(Message.ClickedSendOrder())
      .resolve(StartOrder, Message.StartedOrder({ orderId: ticketId }))
      .fail(firstSend, { _tag: "Unknown", commandId: "command-1" })
      .sent(ToastProvider, toast("error", unreachable));
    expect(s.model.isPlacingOrder).toBe(false);
    expect(Option.map(s.model.pendingOrder, (pending) => pending.commandId)).toEqual(
      Option.some(Option.some("command-1")),
    );
    // The same ids go out again: a reply lost after the write cannot make a second ticket.
    s.send(Message.ClickedSendOrder())
      .expectExact(retry("command-1"))
      .fail(retry("command-1"), { _tag: "Unknown", commandId: "command-1" })
      .sent(ToastProvider, toast("error", unreachable));
  });

  test("a refusal explains itself, and the next attempt opens a new ticket", () => {
    const s = open("/shop")
      .given(signedIn)
      .send(Message.ClickedSendOrder())
      .resolve(StartOrder, Message.StartedOrder({ orderId: ticketId }))
      .fail(firstSend, {
        _tag: "Rejected",
        commandId: "command-1",
        rejection: new DrinkNotFound({ drinkId: "espresso" }),
      })
      .sent(ToastProvider, toast("error", '"espresso" is not on the menu.'));
    expect(Option.isNone(s.model.pendingOrder)).toBe(true);
    // The old ticket is finished with, so the next attempt opens a new one.
    s.send(Message.ClickedSendOrder())
      .expectExact(StartOrder)
      .resolve(StartOrder, Message.StartedOrder({ orderId: ticketId }))
      .expectExact(firstSend)
      .fail(firstSend, { _tag: "Denied", commandId: "command-2", error: new Unauthorized() })
      .sent(ToastProvider, toast("error", "Sign in to place and view orders."));
  });

  test("the live feed owns the list", () => {
    const s = open("/shop")
      .given(signedIn)
      .send(Message.LoadedOrders({ feed: customerFeed, userId: "user-1", orders: [ticket] }));
    expect(ordersOf(s.model)).toEqual([ticket]);
    expect(readErrors(s.model)).toEqual([]);
  });

  test("a dropped feed keeps the last tickets beside its warning", () => {
    const s = open("/shop")
      .given({ ...signedIn, orders: AsyncResult.success([ticket]) })
      .send(Message.FailedOrders({ feed: customerFeed, userId: "user-1", message: "Dropped" }));
    expect(ordersOf(s.model)).toEqual([ticket]);
    expect(readErrors(s.model)).toEqual(["Dropped"]);
  });
});

const startBrewing = (commandId: Option.Option<string>) =>
  runOrderAction({ commandId, orderId: ticketId, action: "start-brewing" });

describe("staff queue", () => {
  const staffModel: Model = {
    ...modelOn("/staff"),
    viewer: AsyncResult.success(staff),
    orders: AsyncResult.success([ticket]),
  };

  test("an order action shows the reply right away", () => {
    const s = open("/staff")
      .given(staffModel)
      .send(Message.ClickedOrderAction({ orderId: ticketId, action: "start-brewing" }))
      .expectExact(startBrewing(Option.none()));
    expect(s.model.pendingOrderId).toEqual(Option.some(ticketId));
    s.resolve(startBrewing(Option.none()), committed("command-1", orderReply("brewing"), 2)).sent(
      ToastProvider,
      toast("success", "Latte moved to brewing."),
    );
    expect(s.model.pendingOrderId).toEqual(Option.none());
    // The reply drives the toast and the pending flag; the feed still owns the queue.
    expect(ordersOf(s.model)).toEqual([ticket]);
  });

  test("an uncertain action is retried with the command id it reported", () => {
    open("/staff")
      .given(staffModel)
      .send(Message.ClickedOrderAction({ orderId: ticketId, action: "start-brewing" }))
      .fail(startBrewing(Option.none()), { _tag: "Unknown", commandId: "command-1" })
      .sent(ToastProvider, toast("error", unreachable))
      .send(Message.ClickedOrderAction({ orderId: ticketId, action: "start-brewing" }))
      .expectExact(startBrewing(Option.some("command-1")));
  });

  test("a refused action says why, and the next attempt gets a new command id", () => {
    const s = open("/staff")
      .given(staffModel)
      .send(Message.ClickedOrderAction({ orderId: ticketId, action: "start-brewing" }))
      .fail(startBrewing(Option.none()), {
        _tag: "Rejected",
        commandId: "command-1",
        rejection: new StaffOnly(),
      })
      .sent(ToastProvider, toast("error", "Only coffee-shop staff can do that."));
    expect(s.model.pendingOrderId).toEqual(Option.none());
    s.send(Message.ClickedOrderAction({ orderId: ticketId, action: "start-brewing" })).expectExact(
      startBrewing(Option.none()),
    );
  });

  test("a failure inside the open drawer also shows in the drawer", () => {
    const s = open("/staff")
      .given(staffModel)
      .send(Message.ClickedInspectOrder({ orderId: ticketId }))
      .send(Message.ClickedOrderAction({ orderId: ticketId, action: "start-brewing" }))
      .fail(startBrewing(Option.none()), {
        _tag: "Rejected",
        commandId: "command-1",
        rejection: new StaffOnly(),
      })
      .sent(ToastProvider, toast("error", "Only coffee-shop staff can do that."));
    expect(s.model.detailsError).toEqual(Option.some("Only coffee-shop staff can do that."));
    s.send(Message.RequestedCloseDetails({ reason: "escape-key" })).send(
      Message.SettledDetails({ open: false }),
    );
    expect(Option.isNone(s.model.selectedOrderId)).toBe(true);
    expect(Option.isNone(s.model.detailsError)).toBe(true);
  });

  test("a staff queue message from another staff account is ignored", () => {
    const s = open("/staff")
      .given(staffModel)
      .send(Message.LoadedOrders({ feed: staffFeed, userId: "user-9", orders: [] }));
    expect(ordersOf(s.model)).toEqual([ticket]);
  });
});

describe("theme", () => {
  test("toggling persists the new preference", () => {
    const s = open("/shop")
      .given(modelOn("/shop"))
      .send(Message.ClickedToggleTheme())
      .expectExact(ApplyTheme.make({ theme: "dark" }));
    expect(s.model.theme).toBe("dark");
  });
});

describe("navigation", () => {
  test("going from the staff page to the shop loads the menu", () => {
    const s = open("/staff")
      .given({ ...modelOn("/staff"), viewer: AsyncResult.success(staff) })
      .send(Message.ChangedRoute({ route: routeOf("/shop") }))
      .expectHas(FetchMenu)
      .resolve(FetchMenu, Message.SucceededFetchMenu({ menu: [latte] }));
    expect(menuOf(s.model)).toHaveLength(1);
  });

  test("a route change closes the menu drawer and the page's overlays", () => {
    const s = open("/staff")
      .given({ ...modelOn("/staff"), viewer: AsyncResult.success(staff), menuOpen: true })
      .send(Message.ClickedInspectOrder({ orderId: ticketId }))
      .send(Message.ChangedRoute({ route: routeOf("/shop") }));
    expect(s.model.menuOpen).toBe(false);
    expect(s.model.detailsOpen).toBe(false);
    expect(Option.isNone(s.model.selectedOrderId)).toBe(true);
  });

  test("the menu button opens the drawer, and Escape closes it", () => {
    const s = open("/shop").given(modelOn("/shop")).send(Message.ClickedOpenMenu());
    expect(s.model.menuOpen).toBe(true);
    s.send(Message.RequestedCloseMenu({ reason: "escape-key" }));
    expect(s.model.menuOpen).toBe(false);
  });

  test("a menu link to the page already shown still closes the drawer", () => {
    const s = open("/shop")
      .given({ ...modelOn("/shop"), menuOpen: true })
      .send(Message.ClickedMenuLink());
    expect(s.model.menuOpen).toBe(false);
  });

  test("switching accounts drops the previous orders", () => {
    const s = open("/shop")
      .given({
        ...modelOn("/shop"),
        viewer: AsyncResult.success(customer),
        orders: AsyncResult.success([ticket]),
      })
      .send(
        Message.SucceededFetchViewer({
          viewer: { ...customer, userId: "user-9", displayName: "Bo" },
        }),
      )
      .expectHas(FetchMenu);
    expect(ordersOf(s.model)).toEqual([]);
  });

  test("signed-in visitors on the MCP login page continue to authorize", () => {
    open("/login/mcp")
      .given(modelOn("/login/mcp"))
      .send(Message.SucceededFetchViewer({ viewer: customer }))
      .expectExact(loadMcpAuthorize());
  });

  test("navigating to the MCP login page while signed in continues to authorize", () => {
    open("/staff")
      .given({
        ...modelOn("/staff"),
        viewer: AsyncResult.success(customer),
        menu: AsyncResult.success([latte]),
      })
      .send(Message.ChangedRoute({ route: routeOf("/login/mcp") }))
      .expectExact(loadMcpAuthorize());
  });

  test("a detour through an unknown page clears the orders, and the next snapshot refills them", () => {
    const s = open("/shop")
      .given({
        ...modelOn("/shop"),
        viewer: AsyncResult.success(customer),
        menu: AsyncResult.success([latte]),
        orders: AsyncResult.success([ticket]),
      })
      .send(Message.ChangedRoute({ route: routeOf("/nope") }));
    expect(ordersOf(s.model)).toEqual([]);
    s.send(Message.ChangedRoute({ route: routeOf("/shop") }))
      .expectNone()
      .send(Message.LoadedOrders({ feed: customerFeed, userId: "user-1", orders: [ticket] }));
    expect(ordersOf(s.model)).toEqual([ticket]);
  });

  test("a feed message for another account is ignored", () => {
    const s = open("/shop")
      .given({
        ...modelOn("/shop"),
        viewer: AsyncResult.success(customer),
        menu: AsyncResult.success([latte]),
        orders: AsyncResult.success([ticket]),
      })
      .send(
        Message.LoadedOrders({
          feed: { _tag: "CustomerOrders", customerId: "user-9" },
          userId: "user-9",
          orders: [],
        }),
      )
      .send(
        Message.FailedOrders({
          feed: staffFeed,
          userId: "user-2",
          message: "Live updates disconnected.",
        }),
      );
    expect(ordersOf(s.model)).toEqual([ticket]);
    expect(readErrors(s.model)).toEqual([]);
  });
});

const feedOf = (path: string, viewer: Viewer) =>
  Option.getOrElse(feedFor(viewer, routeOf(path)), () => "none");

describe("feeds", () => {
  test("only the page's own feed is shown to its own viewer", () => {
    expect([
      feedOf("/shop", customer),
      feedOf("/coffee-shop", customer),
      feedOf("/staff", staff),
      feedOf("/staff", customer),
      feedOf("/login/mcp", customer),
      feedOf("/nope", customer),
      feedOf("/shop", { kind: "anonymous" }),
    ]).toEqual([
      { _tag: "CustomerOrders", customerId: "user-1" },
      { _tag: "CustomerOrders", customerId: "user-1" },
      { _tag: "OrderQueue" },
      "none",
      "none",
      "none",
      "none",
    ]);
  });
});
