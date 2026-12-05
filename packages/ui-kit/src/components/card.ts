import { cva, type VariantProps } from "class-variance-authority";
import type { Html } from "effect/ui/html";
import { cn } from "#ui/lib/utils.ts";
import { H3, Text } from "#ui/components/text.ts";

const cardVariants = cva(
  "inline-block border-2 rounded shadow-md transition-all hover:shadow-none",
  {
    variants: { surface: { card: "bg-card", background: "bg-background" } },
    defaultVariants: { surface: "card" },
  },
);

export type CardSurface = NonNullable<VariantProps<typeof cardVariants>["surface"]>;

export interface CardProps {
  readonly surface?: CardSurface;
  readonly className?: string;
}

export const Card = <M>(h: Html.H<M>, props: CardProps = {}) =>
  h.div.class(cn(cardVariants({ surface: props.surface }), props.className));

export const CardHeader = <M>(h: Html.H<M>, className?: string) =>
  h.div.class(cn("flex flex-col justify-start p-4", className));

export const CardContent = <M>(h: Html.H<M>, className?: string) =>
  h.div.class(cn("p-4", className));

/** A card header with a title and an optional muted description. */
export const CardTitleHeader = <M>(h: Html.H<M>, title: string, description?: string) =>
  CardHeader(h, "border-b border-border").children(
    H3(h).children(title),
    description !== undefined && Text(h, "text-sm text-muted-foreground").children(description),
  );
