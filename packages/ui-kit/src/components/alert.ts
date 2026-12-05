import { cva, type VariantProps } from "class-variance-authority";
import type { Html } from "effect/ui/html";
import { cn } from "#ui/lib/utils.ts";
import { H5 } from "#ui/components/text.ts";

const alertVariants = cva("relative w-full rounded border-2 p-4", {
  variants: {
    status: {
      error: "bg-alert-error text-alert-error-foreground border-alert-error-foreground",
      success: "bg-alert-success text-alert-success-foreground border-alert-success-foreground",
      warning: "bg-alert-warning text-alert-warning-foreground border-alert-warning-foreground",
      info: "bg-alert-info text-alert-info-foreground border-alert-info-foreground",
    },
    surface: {
      status: "",
      card: "bg-card border-border",
      background: "bg-background border-border",
    },
  },
});

export type AlertStatus = NonNullable<VariantProps<typeof alertVariants>["status"]>;
export type AlertSurface = NonNullable<VariantProps<typeof alertVariants>["surface"]>;

export interface AlertProps {
  readonly status?: AlertStatus;
  readonly surface?: AlertSurface;
  readonly title: string;
}

/**
 * An alert with a title. Children chained on the result form its description;
 * an alert without them is the title alone.
 */
export const Alert = <M>(h: Html.H<M>, props: AlertProps) =>
  h.div.class("text-muted-foreground empty:hidden").forward((description) =>
    h.div
      .attr("role", "alert")
      .class(cn(alertVariants({ status: props.status, surface: props.surface })))
      .children(H5(h).children(props.title), description),
  );
