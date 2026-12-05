import { Option } from "effect";
import { Button } from "@effect-coffee-shop/ui-kit/components/button";
import { Overlay } from "@effect-coffee-shop/ui-kit/components/overlay";
import { H3, H4, Text } from "@effect-coffee-shop/ui-kit/components/text";
import { formatOrderTime, formatPrice } from "#features/coffee-shop/lib/coffee.ts";
import { formatOrderItems } from "#features/coffee-shop/lib/order-display.ts";
import { Message } from "#app/message.ts";
import type { Model } from "#app/model.ts";
import { AssistantCard } from "#app/view/assistant.ts";
import { ComposerCard } from "#app/view/composer.ts";
import { OrdersCard } from "#app/view/orders.ts";
import { StatusBadge, type H } from "#app/view/shared.ts";

/** The composer and the customer's tickets, shown once someone is signed in. */
export const CustomerWorkspace = (h: H, model: Model) =>
  h.div
    .class("grid gap-5")
    .children(
      AssistantCard(h, model),
      h.div
        .class("grid gap-5 xl:grid-cols-customer-workspace")
        .children(ComposerCard(h, model), h.div.id("my-orders").children(OrdersCard(h, model))),
    );

/** The ticket just placed; it stays drawn while the dialog fades out, then settles away. */
export const ReceiptDialog = (h: H, model: Model) => {
  const order = Option.getOrUndefined(model.receipt);
  return Overlay(h, {
    key: "receipt-dialog",
    open: model.receiptOpen,
    placement: "center",
    title: "Order sent to the queue",
    description: "Review the new ticket, then keep ordering or jump to active tickets.",
    body:
      order === undefined
        ? []
        : [
            h.div
              .class("flex flex-wrap items-center gap-3")
              .children(
                StatusBadge(h, order.status),
                Text(h, "text-sm text-muted-foreground").children(
                  `Ticket ${order.id} opened at ${formatOrderTime(order.createdAt)}`,
                ),
              ),
            H3(h).children(order.customerName),
            Text(h, "text-lg").children(formatOrderItems(order)),
            H4(h, "text-2xl").children(formatPrice(order.totalPriceCents)),
          ],
    close: { label: "Keep ordering", variant: "outline" },
    after: [Button(h).on("click", Message.ClickedOpenMyOrders()).children("Open my orders")],
    onRequestClose: (reason) => Message.RequestedCloseReceipt({ reason }),
    onSettled: (open) => Message.SettledReceipt({ open }),
  });
};
