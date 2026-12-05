import type { Html } from "effect/ui/html";
import { Alert } from "@effect-coffee-shop/ui-kit/components/alert";
import { Badge, type BadgeVariant } from "@effect-coffee-shop/ui-kit/components/badge";
import { Card, CardContent } from "@effect-coffee-shop/ui-kit/components/card";
import { Progress } from "@effect-coffee-shop/ui-kit/components/progress";
import { Text } from "@effect-coffee-shop/ui-kit/components/text";
import { getStatusLabel } from "#features/coffee-shop/lib/coffee.ts";
import type { OrderStatus } from "#features/coffee-shop/lib/coffee.ts";
import type { Message } from "#app/message.ts";

/** The builder every app view draws with. */
export type H = Html.H<Message>;

const badgeVariants = {
  pending: "default",
  brewing: "warning",
  ready: "success",
  "picked-up": "primary",
  cancelled: "danger",
} satisfies Record<OrderStatus, BadgeVariant>;

export const StatusBadge = (h: H, status: OrderStatus) =>
  Badge(h, { size: "pill", variant: badgeVariants[status] }).children(getStatusLabel(status));

interface Metric {
  readonly label: string;
  readonly value: string;
  readonly progress?: number;
}

export const MetricStrip = (h: H, metrics: readonly Metric[]) =>
  Card(h).children(
    CardContent(h, "flex flex-wrap gap-5 p-4").children(
      metrics.map((metric) =>
        h.div
          .key(metric.label)
          .class("grid min-w-20 gap-1")
          .children(
            Text(h, "text-xs text-muted-foreground").children(metric.label),
            Text(h, "text-2xl font-semibold").children(metric.value),
            metric.progress !== undefined && Progress(h, metric.progress),
          ),
      ),
    ),
  );

export const WorkspaceWarning = (h: H, message: string) =>
  Alert(h, { status: "warning", title: "Workspace warning" }).children(message);
