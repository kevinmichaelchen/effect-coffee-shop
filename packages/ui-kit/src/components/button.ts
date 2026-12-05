import { cva, type VariantProps } from "class-variance-authority";
import type { Html } from "effect/ui/html";
import { cn } from "#ui/lib/utils.ts";

const buttonVariants = cva(
  "font-head transition-all rounded outline-hidden cursor-pointer duration-200 font-medium flex items-center disabled:cursor-not-allowed disabled:opacity-60",
  {
    variants: {
      variant: {
        default:
          "shadow-md hover:shadow active:shadow-none bg-primary text-primary-foreground border-2 border-black transition hover:translate-y-1 active:translate-y-2 active:translate-x-1 hover:bg-primary-hover",
        secondary:
          "shadow-md hover:shadow active:shadow-none bg-secondary shadow-primary text-secondary-foreground border-2 border-black transition hover:translate-y-1 active:translate-y-2 active:translate-x-1 hover:bg-secondary-hover",
        outline:
          "shadow-md hover:shadow active:shadow-none bg-transparent border-2 transition hover:translate-y-1 active:translate-y-2 active:translate-x-1",
        link: "bg-transparent hover:underline",
        ghost: "bg-transparent hover:bg-accent",
      },
      size: {
        sm: "px-3 py-1 text-sm shadow hover:shadow-none",
        md: "px-4 py-1.5 text-base",
        lg: "px-6 lg:px-8 py-2 lg:py-3 text-base lg:text-lg",
        icon: "p-2",
      },
    },
    defaultVariants: { size: "md", variant: "default" },
  },
);

export type ButtonVariant = NonNullable<VariantProps<typeof buttonVariants>["variant"]>;
export type ButtonSize = NonNullable<VariantProps<typeof buttonVariants>["size"]>;

export interface ButtonStyle {
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  readonly className?: string;
}

/** The kit's button classes, for a button another component draws (such as a dialog's close). */
export const buttonClass = (style: ButtonStyle = {}): string =>
  cn(buttonVariants({ size: style.size, variant: style.variant }), style.className);

export interface ButtonProps extends ButtonStyle {
  readonly disabled?: boolean;
  /** `submit` lets a button send its form; buttons default to `button`. */
  readonly type?: "button" | "submit";
}

/** A styled `<button>`; chain its handler and children on the result. */
export const Button = <M>(h: Html.H<M>, props: ButtonProps = {}) =>
  h.button
    .attr("type", props.type ?? "button")
    .disabled(props.disabled ?? false)
    .class(buttonClass(props));

/** A link that looks like a button. Navigation stays a real anchor. */
export const LinkButton = <M>(h: Html.H<M>, href: string, style: ButtonStyle = {}) =>
  h.a.attr("href", href).class(buttonClass(style));
