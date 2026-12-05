# UI

- State lives in the Model; only `update` changes it. Effects are Commands or Subscriptions.
- Build views from `@effect-coffee-shop/ui-kit/components/*`; add a variant instead of one-off classes.
- Overlays use the `effect/ui/kit` Dialog through the kit's `Overlay`; toasts go to the Shell's `ToastProvider`.
- New Message: add a `Story` test (`effect/ui/testing`). New UI: add an `HtmlScene` test (`effect/ui/html/testing`).
