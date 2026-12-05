import { Option } from "effect";
import { Alert } from "@effect-coffee-shop/ui-kit/components/alert";
import { Button } from "@effect-coffee-shop/ui-kit/components/button";
import { Card, CardContent, CardTitleHeader } from "@effect-coffee-shop/ui-kit/components/card";
import { Table, TableCell, TableHead, TableRow } from "@effect-coffee-shop/ui-kit/components/table";
import { H4, Text } from "@effect-coffee-shop/ui-kit/components/text";
import {
  formatOrderTime,
  formatPrice,
  getOrderActions,
  isActiveOrder,
} from "#features/coffee-shop/lib/coffee.ts";
import { formatOrderItems, getOrderTitle } from "#features/coffee-shop/lib/order-display.ts";
import type { OrderTicket } from "#features/coffee-shop/lib/coffee.ts";
import { Message } from "#app/message.ts";
import { ordersOf, type Model } from "#app/model.ts";
import { DetailsDrawer } from "#app/view/staffDetails.ts";
import { StatusBadge, type H } from "#app/view/shared.ts";

const recentLimit = 6;

export const staffSnapshot = (model: Model) => {
  const orders = ordersOf(model);
  const active = orders.filter(isActiveOrder);
  return {
    active,
    history: orders.filter((order) => !isActiveOrder(order)).toReversed(),
    ready: active.filter((order) => order.status === "ready").length,
  };
};

const RowActions = (h: H, order: OrderTicket, pendingOrderId: Option.Option<string>) =>
  h.div.class("flex flex-wrap gap-2").children(
    getOrderActions(order.status).map((option) =>
      Button(h, {
        disabled: Option.contains(pendingOrderId, order.id),
        size: "sm",
        variant: option.action === "cancel" ? "ghost" : "outline",
      })
        .key(option.action)
        .on("click", Message.ClickedOrderAction({ orderId: order.id, action: option.action }))
        .children(option.label),
    ),
  );

const QueueTable = (h: H, model: Model, orders: readonly OrderTicket[]) =>
  Table(h, {
    head: ["Ticket", "Drink", "Customer", "Status", "Opened", "Actions"].map((label) =>
      TableHead(h, label),
    ),
    rows: orders.map((order) =>
      TableRow(h, order.id).children(
        TableCell(h, "font-medium").children(order.id),
        TableCell(h).attr("title", formatOrderItems(order)).children(getOrderTitle(order)),
        TableCell(h).children(order.customerName),
        TableCell(h).children(StatusBadge(h, order.status)),
        TableCell(h).children(formatOrderTime(order.createdAt)),
        TableCell(h, "space-y-2").children(
          RowActions(h, order, model.pendingOrderId),
          Button(h, { size: "sm", variant: "ghost" })
            .on("click", Message.ClickedInspectOrder({ orderId: order.id }))
            .children("Details"),
        ),
      ),
    ),
  });

const QueueBoard = (h: H, model: Model, orders: readonly OrderTicket[]) =>
  Card(h, { className: "w-full" }).children(
    CardTitleHeader(h, "Barista queue", "Move active tickets through the line."),
    CardContent(h).children(
      orders.length === 0
        ? Alert(h, { status: "info", surface: "card", title: "No active tickets" }).children(
            "Fresh orders will appear here as soon as they are placed.",
          )
        : QueueTable(h, model, orders),
    ),
  );

const RecentActivity = (h: H, orders: readonly OrderTicket[]) =>
  orders.length > 0 &&
  Card(h, { className: "w-full" }).children(
    CardTitleHeader(h, "Recent activity"),
    CardContent(h, "grid gap-3").children(
      orders.map((order) =>
        h.button
          .key(order.id)
          .attr("type", "button")
          .class(
            "grid gap-2 rounded-md border border-border bg-background p-3 text-left transition hover:bg-muted/50",
          )
          .on("click", Message.ClickedInspectOrder({ orderId: order.id }))
          .children(
            h.div
              .class("flex flex-wrap items-center justify-between gap-3")
              .children(H4(h).children(order.customerName), StatusBadge(h, order.status)),
            Text(h, "text-sm text-muted-foreground").children(
              `${formatOrderItems(order)} · ${formatPrice(order.totalPriceCents)} · ${formatOrderTime(order.createdAt)}`,
            ),
          ),
      ),
    ),
  );

export const StaffQueue = (h: H, model: Model) => {
  const { active, history } = staffSnapshot(model);
  return h.section
    .class("grid gap-5")
    .children(
      QueueBoard(h, model, active),
      RecentActivity(h, history.slice(0, recentLimit)),
      DetailsDrawer(h, model),
    );
};

export const StaffAccessWarning = (h: H) =>
  Alert(h, { status: "warning", title: "Staff access required" }).children(
    "This account can place orders, but it is not on the staff allowlist for queue actions.",
  );
