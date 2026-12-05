import { Option } from "effect";
import { Alert } from "@effect-coffee-shop/ui-kit/components/alert";
import { Button } from "@effect-coffee-shop/ui-kit/components/button";
import { Card, CardContent, CardTitleHeader } from "@effect-coffee-shop/ui-kit/components/card";
import { TextField } from "@effect-coffee-shop/ui-kit/components/field";
import { H3, Text } from "@effect-coffee-shop/ui-kit/components/text";
import type { AuthenticatedViewer } from "#features/auth/lib/viewer.ts";
import { Message } from "#app/message.ts";
import { viewerOf, type AuthAction, type Model } from "#app/model.ts";
import type { H } from "#app/view/shared.ts";

const pendingLabels = {
  "create-account": "Waiting for your passkey…",
  "sign-in": "Checking your passkey…",
  "sign-out": "Signing you out…",
} satisfies Record<AuthAction, string>;

interface GateCopy {
  readonly title: string;
  readonly description: string;
}

const PasskeyActions = (h: H, isPending: boolean) =>
  h.div
    .class("flex flex-wrap gap-3")
    .children(
      Button(h, { disabled: isPending })
        .on("click", Message.ClickedCreateAccount())
        .children("Create account with passkey"),
      Button(h, { disabled: isPending, variant: "outline" })
        .on("click", Message.ClickedSignIn())
        .children("Sign in with passkey"),
    );

const PasskeyGate = (h: H, model: Model, copy: GateCopy) => {
  const isPending = Option.isSome(model.pendingAuth);
  return Card(h, { className: "w-full" }).children(
    CardTitleHeader(h, copy.title, copy.description),
    CardContent(h, "grid gap-5").children(
      TextField(h, {
        id: "passkey-display-name",
        label: "Name on your order",
        value: model.displayName,
        placeholder: "Taylor",
        autocomplete: "name",
        disabled: isPending,
        onInput: (value) => Message.ChangedDisplayName({ value }),
        helperText: "New customers register once, then come back with a single passkey tap.",
      }),
      PasskeyActions(h, isPending),
      Option.isSome(model.pendingAuth) &&
        Alert(h, {
          status: "info",
          surface: "background",
          title: pendingLabels[model.pendingAuth.value],
        }).children("Use your device’s passkey prompt to continue."),
      Option.isSome(model.authError) &&
        Alert(h, { status: "warning", title: "Could not complete passkey flow" }).children(
          model.authError.value,
        ),
    ),
  );
};

const copyLabels = { idle: "Copy ID", copied: "Copied", failed: "Copy failed" } satisfies Record<
  Model["copyState"],
  string
>;

const SessionIdentity = (h: H, viewer: AuthenticatedViewer, copyState: Model["copyState"]) =>
  h.div
    .class("grid gap-1.5")
    .children(
      h.div
        .class("flex flex-wrap items-center gap-2")
        .children(
          h.span.class("size-2 rounded-full bg-status-online"),
          Text(h, "text-sm text-muted-foreground").children(`Signed in · ${viewer.kind}`),
        ),
      H3(h).children(viewer.displayName),
      Text(h, "text-sm text-muted-foreground").children(
        "Orders placed here are scoped to your account.",
      ),
      h.div
        .class("flex flex-wrap items-center gap-2 pt-1")
        .children(
          Text(h, "text-xs uppercase tracking-label text-muted-foreground").children("User ID"),
          h.code
            .class("rounded border border-border bg-muted px-2 py-1 font-mono text-xs")
            .children(viewer.userId),
          Button(h, { className: "min-w-24 justify-center", size: "sm", variant: "outline" })
            .on("click", Message.ClickedCopyUserId())
            .children(copyLabels[copyState]),
        ),
    );

const SessionCard = (h: H, model: Model, viewer: AuthenticatedViewer) =>
  Card(h, { className: "w-full" }).children(
    CardContent(
      h,
      "flex flex-col gap-4 p-4 md:flex-row md:items-center md:justify-between",
    ).children(
      SessionIdentity(h, viewer, model.copyState),
      Button(h, { disabled: Option.isSome(model.pendingAuth), variant: "outline" })
        .on("click", Message.ClickedSignOut())
        .children("Sign out"),
    ),
  );

/** The session card when signed in, otherwise the passkey gate. */
export const AuthGate = (h: H, model: Model, copy: GateCopy) => {
  const viewer = viewerOf(model);
  return viewer.kind === "anonymous" ? PasskeyGate(h, model, copy) : SessionCard(h, model, viewer);
};
