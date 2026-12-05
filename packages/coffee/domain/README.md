# Coffee Domain

The coffee shop as an [`@alchemy.run/domain`](https://main.alchemy.run/domain/what-is-ddd/) model,
one building block per `<Noun>.<kind>.ts` file. It runs on `Domain.InMemory` in tests and on Durable
Objects or Rivet in production, hosted by [`coffee-server`](../server).

| Order lifecycle                                                                                                                                    | Checkout                                                                                      |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| ![Order lifecycle: pending to brewing to ready to picked-up, cancellable while pending or brewing](../../../docs/architecture/order-lifecycle.svg) | ![Checkout commits the cart and order together](../../../docs/architecture/checkout-flow.svg) |

> [!NOTE]
> Staff authority comes from deployment configuration (`COFFEE_STAFF_USER_IDS`), never from the
> session. Each command's `decide` and each view's Layer authorize against `CurrentActor`.

[`test/CoffeeShop.story.test.ts`](test/CoffeeShop.story.test.ts) specifies the model as given/when/then
stories.
