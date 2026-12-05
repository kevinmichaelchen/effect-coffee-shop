import { Option } from "effect";
import { Alert } from "@effect-coffee-shop/ui-kit/components/alert";
import { Button } from "@effect-coffee-shop/ui-kit/components/button";
import { Card, CardContent, CardTitleHeader } from "@effect-coffee-shop/ui-kit/components/card";
import { SelectField, TextAreaField, TextField } from "@effect-coffee-shop/ui-kit/components/field";
import { drinkSizes } from "#features/coffee-shop/lib/coffee.ts";
import { usualDraft } from "#features/coffee-shop/lib/usual.ts";
import { composerFor, type Composer } from "#app/draft.ts";
import { Message } from "#app/message.ts";
import { menuOf, ordersOf, type Model } from "#app/model.ts";
import { OrderPreview } from "#app/view/preview.ts";
import type { H } from "#app/view/shared.ts";

const toLabel = (value: string): string => value.replaceAll("-", " ");
const options = (values: readonly string[]) =>
  values.map((value) => ({ label: toLabel(value), value }));

const DrinkPicker = (h: H, model: Model, composer: Composer) =>
  h.div.class("flex flex-wrap gap-2").children(
    menuOf(model).map((item) =>
      Button(h, {
        size: "sm",
        variant: item.id === composer.draft.drinkId ? "secondary" : "outline",
      })
        .key(item.id)
        .on("click", Message.ClickedSelectDrink({ drinkId: item.id }))
        .children(item.name),
    ),
  );

const Cell = (h: H) => h.div.class("min-w-0");

const SizeAndMilk = (h: H, composer: Composer) => {
  const { draft, item } = composer;
  return h.div.class("grid gap-4 md:grid-cols-2").children(
    Cell(h).children(
      SelectField(h, {
        id: "order-size",
        label: "Size",
        value: draft.size,
        options: options(drinkSizes),
        onChange: (value) => Message.ChangedDrinkSize({ value }),
      }),
    ),
    Cell(h).children(
      SelectField(h, {
        id: "order-milk",
        label: "Milk",
        value: draft.milk,
        options: options(item.availableMilks),
        onChange: (value) => Message.ChangedMilk({ value }),
      }),
    ),
  );
};

const TemperatureAndShots = (h: H, composer: Composer) => {
  const { draft, item } = composer;
  return h.div.class("grid gap-4 md:grid-cols-2").children(
    Cell(h).children(
      SelectField(h, {
        id: "order-temperature",
        label: "Temperature",
        value: draft.temperature,
        options: options(item.availableTemperatures),
        onChange: (value) => Message.ChangedTemperature({ value }),
      }),
    ),
    Cell(h).children(
      TextField(h, {
        id: "order-shots",
        label: "Shots",
        type: "number",
        min: 0,
        max: item.maxShots,
        value: String(draft.shots),
        disabled: item.kind === "tea",
        helperText: item.kind === "tea" ? "Tea stays at zero shots." : `Max ${item.maxShots} shots`,
        onInput: (value) => Message.ChangedShots({ value }),
      }),
    ),
  );
};

/** The frequency table's suggestion: one tap back to the drink this customer orders most. */
const UsualChip = (h: H, model: Model) =>
  Option.match(usualDraft(ordersOf(model), menuOf(model)), {
    onNone: () => undefined,
    onSome: (usual) =>
      h.div.class("flex flex-wrap items-center gap-2").children(
        Button(h, { size: "sm", variant: "secondary" })
          .on("click", Message.ClickedUseUsual())
          .children(
            `Your usual: ${usual.size} ${toLabel(usual.milk === "none" ? "" : `${usual.milk} `)}${
              menuOf(model).find((item) => item.id === usual.drinkId)?.name ?? usual.drinkId
            }`,
          ),
      ),
  });

const OrderFields = (h: H, model: Model, composer: Composer) =>
  h.div.class("grid gap-4").children(
    UsualChip(h, model),
    DrinkPicker(h, model, composer),
    SelectField(h, {
      id: "order-drink",
      label: "Drink",
      value: composer.draft.drinkId,
      options: menuOf(model).map((entry) => ({ label: entry.name, value: entry.id })),
      onChange: (drinkId) => Message.ClickedSelectDrink({ drinkId }),
    }),
    SizeAndMilk(h, composer),
    TemperatureAndShots(h, composer),
    h.div.class("grid gap-4 md:grid-cols-2").children(
      Cell(h).children(
        TextField(h, {
          id: "order-quantity",
          label: "Quantity",
          type: "number",
          min: 1,
          value: String(composer.draft.quantity),
          onInput: (value) => Message.ChangedQuantity({ value }),
        }),
      ),
    ),
    TextAreaField(h, {
      id: "order-notes",
      label: "Notes",
      value: composer.draft.notes,
      placeholder: "No lid, extra dry, quick pickup...",
      helperText: "Optional barista note.",
      onInput: (value) => Message.ChangedNotes({ value }),
    }),
  );

export const ComposerCard = (h: H, model: Model) =>
  Option.match(composerFor(menuOf(model), model.draft), {
    onNone: () =>
      Alert(h, { status: "info", surface: "card", title: "Loading customer tools" }).children(
        "Waiting for the menu to arrive from the backend.",
      ),
    onSome: (composer) =>
      Card(h, { className: "w-full" }).children(
        CardTitleHeader(h, "Build an order", "Menu constraints come from the backend."),
        CardContent(h, "grid gap-5 lg:grid-cols-order-composer").children(
          OrderFields(h, model, composer),
          OrderPreview(h, model, composer),
        ),
      ),
  });
