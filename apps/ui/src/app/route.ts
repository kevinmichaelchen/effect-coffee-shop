import { Route } from "effect/ui";

// oxlint-disable-next-line anti-slop-effect/no-manual-tagged-construction -- effect/ui route values have no constructor; Route.redirect takes the plain value.
const shop = { _tag: "Shop", params: {}, search: {} } as const;

/**
 * The app's pages. `/`, `/control-room` and `/coffee-shop` are older names for
 * the customer workspace: the Router replaces them with `/shop`.
 */
export const AppRoute = Route.union(
  {
    Shop: Route.make("/shop"),
    Staff: Route.make("/staff"),
    McpLogin: Route.make("/login/mcp"),
    NotFound: Route.make("/*"),
  },
  Route.redirect("/", () => shop),
  Route.redirect("/control-room", () => shop),
  Route.redirect("/coffee-shop", () => shop),
);
export type AppRoute = typeof AppRoute.Type;

/** Where an MCP client sign-in continues once the viewer is authenticated. */
export const mcpAuthorizePath = "/oauth/coffee/authorize";
