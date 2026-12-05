import { Button } from "@effect-coffee-shop/ui-kit/components/button";
import { Card, CardContent } from "@effect-coffee-shop/ui-kit/components/card";
import { H2, H3, Text } from "@effect-coffee-shop/ui-kit/components/text";
import { formatPrice } from "#features/coffee-shop/lib/coffee.ts";
import type { Composer } from "#app/draft.ts";
import { Message } from "#app/message.ts";
import type { Model } from "#app/model.ts";
import type { H } from "#app/view/shared.ts";

export const OrderPreview = (h: H, model: Model, composer: Composer) => {
  const { draft, item, priceCents } = composer;
  return Card(h, { surface: "background" }).children(
    CardContent(h, "grid gap-4 p-4").children(
      h.div
        .class("grid gap-2")
        .children(
          Text(h, "text-xs text-muted-foreground").children("Summary"),
          H3(h, "text-xl font-semibold").children(item.name),
          Text(h, "text-sm text-muted-foreground").children(
            `${draft.quantity}x, ${draft.size}, ${draft.temperature}, ${draft.milk} milk, ${draft.shots} shot(s)`,
          ),
        ),
      H2(h, "text-3xl font-semibold").children(formatPrice(priceCents)),
      Button(h, { className: "justify-center", disabled: model.isPlacingOrder })
        .on("click", Message.ClickedSendOrder())
        .children(model.isPlacingOrder ? "Sending order…" : "Send to queue"),
    ),
  );
};
