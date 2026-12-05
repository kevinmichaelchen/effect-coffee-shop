import { cva } from "class-variance-authority";
import type { Html } from "effect/ui/html";
import { cn } from "#ui/lib/utils.ts";

const textVariants = cva("font-head", {
  variants: {
    as: {
      p: "font-sans text-base",
      h1: "text-4xl lg:text-5xl font-bold",
      h2: "text-3xl lg:text-4xl font-semibold",
      h3: "text-2xl font-medium",
      h4: "text-xl font-normal",
      h5: "text-lg font-normal",
    },
  },
  defaultVariants: { as: "p" },
});

const textClass = (as: "p" | "h1" | "h2" | "h3" | "h4" | "h5", className: string | undefined) =>
  cn(textVariants({ as }), className);

/** Body copy; chain children on the result. */
export const Text = <M>(h: Html.H<M>, className?: string) => h.p.class(textClass("p", className));

/** Headings, one per level, styled by the kit. */
export const H1 = <M>(h: Html.H<M>, className?: string) => h.h1.class(textClass("h1", className));
export const H2 = <M>(h: Html.H<M>, className?: string) => h.h2.class(textClass("h2", className));
export const H3 = <M>(h: Html.H<M>, className?: string) => h.h3.class(textClass("h3", className));
export const H4 = <M>(h: Html.H<M>, className?: string) => h.h4.class(textClass("h4", className));
export const H5 = <M>(h: Html.H<M>, className?: string) => h.h5.class(textClass("h5", className));
