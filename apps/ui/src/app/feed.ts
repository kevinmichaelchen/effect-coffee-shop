import { Option, Predicate, Schema } from "effect";
import type { Viewer } from "#features/auth/lib/viewer.ts";
import type { AppRoute } from "#app/route.ts";

/** A live list of orders: one customer's own, or the shop's queue for staff. */
export const Feed = Schema.TaggedUnion({
  CustomerOrders: { customerId: Schema.String },
  OrderQueue: {},
});
export type Feed = typeof Feed.Type;

/** The live list the page shows: a customer's own orders, or the staff queue. */
export const feedFor = (viewer: Viewer, route: AppRoute): Option.Option<Feed> =>
  Predicate.isTagged(route, "Shop") && viewer.kind !== "anonymous"
    ? Option.some(Feed.cases.CustomerOrders.make({ customerId: viewer.userId }))
    : Predicate.isTagged(route, "Staff") && viewer.kind === "staff"
      ? Option.some(Feed.cases.OrderQueue.make({}))
      : Option.none();
