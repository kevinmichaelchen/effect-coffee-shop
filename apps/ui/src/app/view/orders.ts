import { Alert } from "@effect-coffee-shop/ui-kit/components/alert";
import { Card, CardContent, CardTitleHeader } from "@effect-coffee-shop/ui-kit/components/card";
import { H4, Text } from "@effect-coffee-shop/ui-kit/components/text";
import { formatOrderTime, formatPrice, isActiveOrder } from "#features/coffee-shop/lib/coffee.ts";
import { formatOrderItems, getOrderTitle } from "#features/coffee-shop/lib/order-display.ts";
import type { OrderTicket } from "#features/coffee-shop/lib/coffee.ts";
import { ordersOf, type Model } from "#app/model.ts";
import { StatusBadge, type H } from "#app/view/shared.ts";

const OrderRow = (h: H, order: OrderTicket) =>
  h.div
    .key(order.id)
    .class("grid gap-2 rounded-md border border-border bg-background p-3")
    .children(
      h.div
        .class("flex flex-wrap items-center justify-between gap-3")
        .children(
          H4(h, "font-semibold").children(getOrderTitle(order)),
          StatusBadge(h, order.status),
        ),
      Text(h, "text-sm text-muted-foreground").children(
        `${order.id} · ${formatPrice(order.totalPriceCents)} · ${formatOrderTime(order.createdAt)}`,
      ),
      Text(h, "text-sm text-muted-foreground").children(formatOrderItems(order)),
    );

const OrderGroup = (h: H, title: string, emptyMessage: string, orders: readonly OrderTicket[]) =>
  h.section
    .class("grid gap-3")
    .children(
      Text(h, "text-xs font-medium text-muted-foreground").children(title),
      orders.length === 0
        ? Alert(h, { status: "info", surface: "background", title: emptyMessage })
        : orders.map((order) => OrderRow(h, order)),
    );

export const OrdersCard = (h: H, model: Model) => {
  const orders = ordersOf(model);
  const active = orders.filter(isActiveOrder);
  const history = orders.filter((order) => !isActiveOrder(order)).toReversed();
  return Card(h, { className: "w-full" }).children(
    CardTitleHeader(h, "My tickets", "Only your account-scoped tickets appear here."),
    CardContent(h, "grid gap-5").children(
      OrderGroup(h, "Active", "No active tickets yet.", active),
      OrderGroup(h, "History", "Closed tickets land here.", history),
    ),
  );
};
