import { Effect, Layer, Option } from "effect";
import { FetchHttpClient } from "effect/http";
import { Router } from "effect/ui";
import { BrowserHost, BrowserRouter } from "effect/ui/html";
import { applyTheme, readTheme } from "@effect-coffee-shop/ui-kit/components/theme";
import { ShellComponent } from "#app/shell.ts";
import { AppRoute } from "#app/route.ts";
import "./index.css";

// Apply the saved theme before the first paint so dark users never see a light flash.
applyTheme(readTheme());

const Main = Layer.suspend(() =>
  Option.match(Option.fromNullishOr(document.getElementById("root")), {
    onNone: () => Layer.effectDiscard(Effect.die("index.html has no #root element")),
    onSome: (root) =>
      BrowserHost.mount(
        ShellComponent,
        Effect.map(Router.props(AppRoute), ({ route }) => ({ route, theme: readTheme() })),
        root,
      ),
  }),
).pipe(
  Layer.provide(BrowserRouter.layer({ routes: AppRoute })),
  Layer.provide(FetchHttpClient.layer),
);

Layer.launch(Main).pipe(Effect.runFork);
