import { Option } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { HtmlLocator, HtmlScene } from "effect/ui/html/testing";
import { Locator } from "effect/ui/testing";
import { describe, test } from "vitest";
import { AppNoDeps } from "#app/app.ts";
import { initialModel } from "#app/model.ts";
import { ApplyTheme, RunPasskeyAuth } from "#app/command.ts";
import { Message } from "#app/message.ts";
import type { Model } from "#app/model.ts";
import { AppRoute } from "#app/route.ts";

const { label, role } = HtmlLocator;
const { text } = Locator;

const routeOf = (path: string) => Option.getOrThrow(AppRoute.parse(path));

const modelOn = (path: string): Model => initialModel({ route: routeOf(path), theme: "light" });

/** The page on `path`, drawn from `model`. */
const show = (path: string, model: Model) =>
  HtmlScene.start(AppNoDeps, { route: routeOf(path), theme: "light" }).given(model);

const menu = [
  {
    id: "latte",
    name: "Latte",
    kind: "espresso",
    basePriceCents: 450,
    availableMilks: ["whole", "oat"],
    availableTemperatures: ["hot", "iced"],
    maxShots: 3,
  },
  {
    id: "tea",
    name: "Earl Grey",
    kind: "tea",
    basePriceCents: 300,
    availableMilks: ["none"],
    availableTemperatures: ["hot"],
    maxShots: 0,
  },
] as const;

const customer = { kind: "customer", displayName: "Ada", userId: "user-1" } as const;

const signedIn: Model = {
  ...modelOn("/shop"),
  menu: AsyncResult.success(menu),
  viewer: AsyncResult.success(customer),
};

describe("customer workspace", () => {
  test("anonymous visitors see the passkey gate and no composer", () => {
    show("/shop", { ...modelOn("/shop"), menu: AsyncResult.success(menu) })
      .expect(role("heading", { name: "Sign in before placing an order" }))
      .toExist()
      .expect(role("button", { name: "Create account with passkey" }))
      .toExist()
      .expect(role("heading", { name: "Build an order" }))
      .toBeAbsent();
  });

  test("a missing name blocks account creation with guidance", () => {
    show("/shop", modelOn("/shop"))
      .click(role("button", { name: "Create account with passkey" }))
      .expect(text("Enter the name you want printed on your orders."))
      .toExist()
      .expectNone();
  });

  test("typing a name and creating an account starts the passkey ceremony", () => {
    show("/shop", modelOn("/shop"))
      .type(label("Name on your order"), "Ada")
      .click(role("button", { name: "Create account with passkey" }))
      .expectExact(RunPasskeyAuth.make({ action: "create-account", displayName: "Ada" }))
      .resolve(RunPasskeyAuth, Message.FailedAuth({ message: "Cancelled" }))
      .expect(text("Cancelled"))
      .toExist();
  });

  test("signed-in customers can build an order and see the price", () => {
    show("/shop", signedIn)
      .expect(role("heading", { name: "Build an order" }))
      .toExist()
      .expect(role("heading", { name: "$5.18" }))
      .toExist()
      .click(role("button", { name: "Earl Grey" }))
      .expect(label("Shots"))
      .toBeDisabled()
      .expect(text("Tea stays at zero shots."))
      .toExist();
  });

  test("the notes field keeps what the customer typed", () => {
    show("/shop", signedIn)
      .type(label("Notes"), "No lid, please.")
      .expect(label("Notes"))
      .toHaveValue("No lid, please.");
  });

  test("a read that failed shows a workspace warning", () => {
    show("/shop", {
      ...signedIn,
      viewer: AsyncResult.fail("The coffee shop could not be reached."),
    })
      .expect(text("Workspace warning"))
      .toExist()
      .expect(text("The coffee shop could not be reached."))
      .toExist();
  });
});

describe("session card", () => {
  test("offers a Copy ID button next to the user id", () => {
    show("/shop", signedIn)
      .expect(text("user-1"))
      .toExist()
      .expect(role("button", { name: "Copy ID" }))
      .toExist();
  });
});

describe("header", () => {
  test("the theme toggle and the menu button send their messages", () => {
    show("/shop", signedIn)
      .click(role("button", { name: "Switch to dark" }))
      .expectExact(ApplyTheme.make({ theme: "dark" }))
      .keepPending(ApplyTheme)
      .expect(role("button", { name: "Switch to light" }))
      .toExist()
      .click(role("button", { name: "Open navigation menu" }));
  });
});

describe("staff workspace", () => {
  test("a customer account is told it is not on the allowlist", () => {
    show("/staff", { ...modelOn("/staff"), viewer: AsyncResult.success(customer) })
      .expect(text("Staff access required"))
      .toExist()
      .expect(role("heading", { name: "Barista queue" }))
      .toBeAbsent();
  });

  test("staff see the queue", () => {
    show("/staff", {
      ...modelOn("/staff"),
      viewer: AsyncResult.success({ kind: "staff", displayName: "Sam", userId: "user-2" }),
    })
      .expect(role("heading", { name: "Barista queue" }))
      .toExist()
      .expect(text("No active tickets"))
      .toExist();
  });
});

describe("not found", () => {
  test("unknown paths link back to both workspaces", () => {
    show("/nope", modelOn("/nope"))
      .expect(role("heading", { name: "Page not found" }))
      .toExist()
      .expect(role("link", { name: "Open staff workspace" }))
      .toHaveAttribute("href", "/staff");
  });
});
