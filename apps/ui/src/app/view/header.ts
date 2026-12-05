import { Button, LinkButton, type ButtonStyle } from "@effect-coffee-shop/ui-kit/components/button";
import { Overlay } from "@effect-coffee-shop/ui-kit/components/overlay";
import { H1, Text } from "@effect-coffee-shop/ui-kit/components/text";
import { ThemeToggle } from "@effect-coffee-shop/ui-kit/components/theme";
import { Message } from "#app/message.ts";
import { ordersOf, type Model } from "#app/model.ts";
import { AppRoute } from "#app/route.ts";
import type { H } from "#app/view/shared.ts";

interface NavLink {
  readonly href: string;
  readonly label: string;
  readonly variant: NonNullable<ButtonStyle["variant"]>;
}

const navLinksFor = (target: "shop" | "staff"): readonly NavLink[] => [
  target === "staff"
    ? { href: AppRoute.Staff.href(), label: "Staff queue", variant: "outline" }
    : { href: AppRoute.Shop.href(), label: "Customer workspace", variant: "outline" },
];

const SessionSummary = (h: H, active: number, total: number) =>
  h.div
    .class("flex flex-wrap items-center gap-3 text-sm text-muted-foreground")
    .children(
      Text(h).children(
        h.span.class("font-semibold text-foreground").children(String(active)),
        " active",
      ),
      Text(h).children(
        h.span.class("font-semibold text-foreground").children(String(total)),
        " total",
      ),
    );

const MenuDrawer = (h: H, model: Model, links: readonly NavLink[], active: number) =>
  Overlay(h, {
    key: "menu-dialog",
    open: model.menuOpen,
    placement: "right",
    title: "Workspace menu",
    description: "Navigation and theme controls.",
    body: [
      SessionSummary(h, active, ordersOf(model).length),
      h.div
        .class("grid gap-2")
        .children(
          links.map((link) =>
            LinkButton(h, link.href, { className: "justify-center", variant: link.variant })
              .key(link.href)
              .on("click", Message.ClickedMenuLink())
              .children(link.label),
          ),
        ),
      ThemeToggle(h, { theme: model.theme, onToggle: Message.ClickedToggleTheme() }),
    ],
    close: { label: "Close", variant: "ghost" },
    onRequestClose: (reason) => Message.RequestedCloseMenu({ reason }),
  });

interface HeaderProps {
  readonly title: string;
  readonly footerLabel: string;
  readonly target: "shop" | "staff";
  readonly active: number;
}

const HeaderRow = (h: H, model: Model, props: HeaderProps, links: readonly NavLink[]) =>
  h.div.class("flex min-h-14 items-start justify-between gap-3").children(
    h.div
      .class("grid min-w-0 flex-1 gap-1")
      .children(
        Text(h, "text-xs font-medium text-muted-foreground").children("Coffee shop"),
        H1(h, "max-w-3xl text-2xl font-semibold leading-tight md:text-3xl").children(props.title),
      ),
    h.div.class("hidden shrink-0 items-center gap-2 md:flex").children(
      links.map((link) =>
        LinkButton(h, link.href, { size: "sm", variant: link.variant })
          .key(link.href)
          .children(link.label),
      ),
      ThemeToggle(h, {
        compact: true,
        theme: model.theme,
        onToggle: Message.ClickedToggleTheme(),
      }),
    ),
    Button(h, { className: "md:hidden", size: "icon", variant: "outline" })
      .attr("aria-label", "Open navigation menu")
      .on("click", Message.ClickedOpenMenu())
      .children("☰"),
  );

export const PageHeader = (h: H, model: Model, props: HeaderProps) => {
  const links = navLinksFor(props.target);
  return h.header
    .class("grid gap-4 border-b border-border pb-4")
    .children(
      HeaderRow(h, model, props, links),
      h.div
        .class("flex flex-wrap items-center justify-between gap-3")
        .children(
          Text(h, "text-sm text-muted-foreground").children(props.footerLabel),
          SessionSummary(h, props.active, ordersOf(model).length),
        ),
      MenuDrawer(h, model, links, props.active),
    );
};
