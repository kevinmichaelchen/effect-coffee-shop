import { Option } from "effect";
import { Alert } from "@effect-coffee-shop/ui-kit/components/alert";
import { Button } from "@effect-coffee-shop/ui-kit/components/button";
import { Overlay } from "@effect-coffee-shop/ui-kit/components/overlay";
import { Text } from "@effect-coffee-shop/ui-kit/components/text";
import { formatOrderTime, formatPrice, getOrderActions } from "#features/coffee-shop/lib/coffee.ts";
import { formatOrderItems, getOrderTitle } from "#features/coffee-shop/lib/order-display.ts";
import { Message } from "#app/message.ts";
import { ordersOf, type Model } from "#app/model.ts";
import { StatusBadge, type H } from "#app/view/shared.ts";

const DetailLine = (h: H, label: string, value: string) =>
  h.div
    .key(label)
    .class("grid gap-1 border-b border-border pb-3")
    .children(Text(h, "text-sm text-muted-foreground").children(label), Text(h).children(value));

/** The selected ticket's drawer; a ticket that left the feed leaves an empty one closing. */
export const DetailsDrawer = (h: H, model: Model) => {
  const selected = Option.flatMap(model.selectedOrderId, (id) =>
    Option.fromNullishOr(ordersOf(model).find((order) => order.id === id)),
  );
  const order = Option.getOrUndefined(selected);
  return Overlay(h, {
    key: "details-dialog",
    open: model.detailsOpen,
    placement: "right",
    title: order === undefined ? "Order details" : getOrderTitle(order),
    description: order === undefined ? undefined : `Ticket ${order.id}`,
    body:
      order === undefined
        ? []
        : [
            Option.isSome(model.detailsError) &&
              Alert(h, { status: "error", title: "Could not update the order" }).children(
                model.detailsError.value,
              ),
            StatusBadge(h, order.status),
            DetailLine(h, "Customer", order.customerName),
            DetailLine(h, "Opened", formatOrderTime(order.createdAt)),
            DetailLine(h, "Items", formatOrderItems(order)),
            DetailLine(h, "Total", formatPrice(order.totalPriceCents)),
          ],
    before:
      order === undefined
        ? []
        : getOrderActions(order.status).map((option) =>
            Button(h, {
              disabled: Option.contains(model.pendingOrderId, order.id),
              variant: option.action === "cancel" ? "ghost" : "default",
            })
              .key(option.action)
              .on("click", Message.ClickedOrderAction({ orderId: order.id, action: option.action }))
              .children(option.label),
          ),
    close: { label: "Close", variant: "ghost" },
    onRequestClose: (reason) => Message.RequestedCloseDetails({ reason }),
    onSettled: (open) => Message.SettledDetails({ open }),
  });
};
