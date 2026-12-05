import { Match } from "effect";
import { Head } from "effect/ui";
import { Card, CardContent } from "@effect-coffee-shop/ui-kit/components/card";
import { LinkButton } from "@effect-coffee-shop/ui-kit/components/button";
import { H1, Text } from "@effect-coffee-shop/ui-kit/components/text";
import { getQueueLoad, isActiveOrder } from "#features/coffee-shop/lib/coffee.ts";
import { menuOf, ordersOf, readErrors, viewerOf, type Model } from "#app/model.ts";
import { AppRoute } from "#app/route.ts";
import { AssistantCard } from "#app/view/assistant.ts";
import { AuthGate } from "#app/view/auth.ts";
import { CustomerWorkspace, ReceiptDialog } from "#app/view/customer.ts";
import { PageHeader } from "#app/view/header.ts";
import { MetricStrip, WorkspaceWarning, type H } from "#app/view/shared.ts";
import { StaffAccessWarning, StaffQueue, staffSnapshot } from "#app/view/staff.ts";

const pageShell = "mx-auto grid min-h-screen w-full max-w-7xl gap-5 px-4 py-5 lg:px-6";

const Warning = (h: H, model: Model) => {
  const [first] = readErrors(model);
  return first !== undefined && WorkspaceWarning(h, first);
};

const ShopPage = (h: H, model: Model) => {
  const orders = ordersOf(model);
  const active = orders.filter(isActiveOrder).length;
  return h.main.class(pageShell).children(
    PageHeader(h, model, {
      active,
      footerLabel: "Order for yourself with passkey-scoped tickets",
      target: "staff",
      title: "Customer workspace",
    }),
    MetricStrip(h, [
      { label: "Menu", value: String(menuOf(model).length) },
      { label: "Active", value: String(active) },
      { label: "History", value: String(orders.length - active) },
    ]),
    Warning(h, model),
    AuthGate(h, model, {
      description: "Create a customer account with one passkey, then come back with a single tap.",
      title: "Sign in before placing an order",
    }),
    viewerOf(model).kind !== "anonymous" && CustomerWorkspace(h, model),
    ReceiptDialog(h, model),
  );
};

const StaffPage = (h: H, model: Model) => {
  const { active, history, ready } = staffSnapshot(model);
  const load = getQueueLoad(active.length);
  const viewer = viewerOf(model);
  return h.main.class(pageShell).children(
    PageHeader(h, model, {
      active: active.length,
      footerLabel: "Staff-only queue management",
      target: "shop",
      title: "Staff workspace",
    }),
    MetricStrip(h, [
      { label: "Active", value: String(active.length) },
      { label: "Ready", value: String(ready) },
      { label: "History", value: String(history.length) },
      { label: "Load", progress: load, value: `${load}%` },
    ]),
    Warning(h, model),
    AuthGate(h, model, {
      description: "Only staff-listed accounts can manage the live queue.",
      title: "Sign in with your staff passkey",
    }),
    viewer.kind === "customer" && StaffAccessWarning(h),
    viewer.kind === "staff" && AssistantCard(h, model),
    viewer.kind === "staff" && StaffQueue(h, model),
  );
};

const NotFoundPage = (h: H) =>
  h.main
    .class("mx-auto grid min-h-screen w-full max-w-3xl place-items-center px-4 py-6")
    .children(
      Card(h, { className: "w-full" }).children(
        CardContent(h, "grid gap-4 p-6 text-center").children(
          H1(h, "text-3xl font-semibold leading-tight").children("Page not found"),
          Text(h, "text-muted-foreground").children(
            "Head back to the customer or staff workspace.",
          ),
          h.div
            .class("flex flex-wrap justify-center gap-3")
            .children(
              LinkButton(h, AppRoute.Shop.href()).children("Open customer workspace"),
              LinkButton(h, AppRoute.Staff.href(), { variant: "outline" }).children(
                "Open staff workspace",
              ),
            ),
        ),
      ),
    );

/** The document title for the page the route shows. */
export const head = (model: Model) => [
  Head.title(
    Match.value(model.route).pipe(
      Match.tag("Staff", () => "Staff workspace | Coffee shop"),
      Match.tag("NotFound", () => "Page not found | Coffee shop"),
      Match.orElse(() => "Customer workspace | Coffee shop"),
    ),
  ),
];

export const view = (h: H, model: Model) =>
  Match.value(model.route).pipe(
    Match.tag("Staff", () => StaffPage(h, model)),
    Match.tag("NotFound", () => NotFoundPage(h)),
    Match.orElse(() => ShopPage(h, model)),
  );
