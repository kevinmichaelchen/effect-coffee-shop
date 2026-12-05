import type { Html } from "effect/ui/html";
import type { View } from "effect/ui";
import { cn } from "#ui/lib/utils.ts";
import { Text } from "#ui/components/text.ts";

const labelClass = "font-head text-sm uppercase tracking-[0.08em]";
const controlClass =
  "px-4 py-2 w-full rounded border-2 shadow-md transition focus:outline-hidden focus:shadow-xs";

export interface SelectOption {
  readonly label: string;
  readonly value: string;
}

export interface FieldBase {
  readonly id: string;
  readonly label: string;
  readonly helperText?: string | undefined;
}

const helpId = (field: FieldBase): string | undefined =>
  field.helperText === undefined ? undefined : `${field.id}-help`;

/** Label above, control in the middle, helper text below: the layout every field shares. */
const FieldShell = <M, C extends View.Children<M>>(h: Html.H<M>, field: FieldBase, control: C) =>
  h.div
    .class("grid gap-2")
    .children(
      h.label.attr("for", field.id).class(labelClass).children(field.label),
      control,
      field.helperText !== undefined &&
        Text(h, "text-sm text-muted-foreground").id(`${field.id}-help`).children(field.helperText),
    );

export interface TextFieldProps<M> extends FieldBase {
  readonly value: string;
  readonly onInput: (value: string) => M;
  readonly type?: "text" | "number";
  readonly placeholder?: string;
  readonly min?: number;
  readonly max?: number;
  readonly disabled?: boolean;
  readonly autocomplete?: string;
}

export const TextField = <M>(h: Html.H<M>, props: TextFieldProps<M>) =>
  FieldShell(h, props, [
    h.input
      .id(props.id)
      .attrs({
        type: props.type ?? "text",
        placeholder: props.placeholder,
        min: props.min === undefined ? undefined : String(props.min),
        max: props.max === undefined ? undefined : String(props.max),
        autocomplete: props.autocomplete,
        "aria-describedby": helpId(props),
      })
      .value(props.value)
      .disabled(props.disabled ?? false)
      .on("input", ({ value }) => props.onInput(value))
      .class(controlClass),
  ]);

export interface TextAreaFieldProps<M> extends FieldBase {
  readonly value: string;
  readonly placeholder: string;
  readonly onInput: (value: string) => M;
}

export const TextAreaField = <M>(h: Html.H<M>, props: TextAreaFieldProps<M>) =>
  FieldShell(h, props, [
    h.textarea
      .id(props.id)
      .attrs({ rows: "4", placeholder: props.placeholder, "aria-describedby": helpId(props) })
      .value(props.value)
      .on("input", ({ value }) => props.onInput(value))
      .class(
        cn(
          "w-full resize-y overflow-y-auto rounded border-2 border-border px-4 py-2 shadow-md transition focus:outline-hidden focus:shadow-xs placeholder:text-muted-foreground",
        ),
      ),
  ]);

export interface SelectFieldProps<M> extends FieldBase {
  readonly value: string;
  readonly options: readonly SelectOption[];
  readonly onChange: (value: string) => M;
}

/** A native select: keyboard, typeahead, and screen-reader support come from the browser. */
export const SelectField = <M>(h: Html.H<M>, props: SelectFieldProps<M>) =>
  FieldShell(h, props, [
    h.select
      .id(props.id)
      .attr("aria-describedby", helpId(props))
      .value(props.value)
      .on("change", ({ value }) => props.onChange(value))
      .class(cn(controlClass, "bg-background"))
      .children(
        props.options.map((option) =>
          h.option
            .key(option.value)
            .attr("value", option.value)
            .selected(option.value === props.value)
            .children(option.label),
        ),
      ),
  ]);
