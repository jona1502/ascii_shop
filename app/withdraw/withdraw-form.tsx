"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef } from "react";
import {
  declarationText,
  maxLengths,
  type Field,
} from "@/lib/withdrawal-rules";
import { withdraw, type WithdrawState } from "./actions";

const empty = { name: "", orderNumber: "", email: "", items: "" };
const initial: WithdrawState = { step: "form", values: empty, errors: {} };

const fields: {
  name: Field;
  label: string;
  hint?: string;
  type?: string;
  autoComplete?: string;
  optional?: boolean;
}[] = [
  { name: "name", label: "Your name", autoComplete: "name" },
  {
    name: "orderNumber",
    label: "Order number",
    hint: "You find it in your order confirmation.",
  },
  {
    name: "email",
    label: "Email address",
    hint: "We send the confirmation of receipt to this address.",
    type: "email",
    autoComplete: "email",
  },
  {
    name: "items",
    label: "Only these items (optional)",
    hint: "Leave empty to withdraw from the whole order.",
    optional: true,
  },
];

export function WithdrawForm({ support }: { support?: string }) {
  const [state, action, pending] = useActionState(withdraw, initial);
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);

  // A new step or a new error is where the reader goes on.
  useEffect(() => {
    if (state === initial) return;
    const invalid = form.current?.querySelector<HTMLElement>(
      "[aria-invalid=true]",
    );
    (invalid ?? heading.current)?.focus();
  }, [state]);

  const { values } = state;
  const rows: [string, string][] = [
    ["Name", values.name],
    ["Order number", values.orderNumber],
    ["Email address", values.email],
    ...(values.items
      ? ([["Only these items", values.items]] satisfies [string, string][])
      : []),
  ];
  const summary = (
    <>
      <p className="border-l-4 border-line pl-4 break-words">
        {declarationText(values.orderNumber)}
      </p>
      <dl className="space-y-2 text-sm">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="text-ink-mute">{label}</dt>
            <dd className="break-words">{value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
  const title = (text: string) => (
    <h2 ref={heading} tabIndex={-1} className="text-xl font-semibold">
      {text}
    </h2>
  );

  if (state.step === "done")
    return (
      <section className="space-y-4">
        {title("We received your declaration")}
        <p>Received on {state.receivedAt}.</p>
        {summary}
        <p className="text-ink-mute">
          A confirmation by email normally follows right away, to{" "}
          {values.email}. Save or print this page. If no email arrives,{" "}
          {support ? (
            <>
              write to{" "}
              <a href={`mailto:${support}`} className="underline">
                {support}
              </a>
            </>
          ) : (
            <>
              contact us through the{" "}
              <Link href="/imprint" className="underline">
                imprint
              </Link>
            </>
          )}
          {" "}and we send it to you.
        </p>
      </section>
    );

  if (state.step === "confirm")
    return (
      <form ref={form} action={action} className="space-y-4">
        {title("Check your declaration")}
        {summary}
        {fields.map(({ name }) => (
          <input key={name} type="hidden" name={name} value={values[name]} />
        ))}
        {state.problem && (
          <p role="alert" className="text-sm text-danger">
            Your declaration has not been received.{" "}
            {state.problem === "limit"
              ? "There were too many attempts, please try again later."
              : "Please try again."}{" "}
            You can also send it{" "}
            {support ? `by email to ${support}` : "to the address in our imprint"}
            .
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <button
            className="btn"
            name="intent"
            value="confirm"
            disabled={pending}
          >
            Confirm withdrawal
          </button>
          <button
            className="btn-secondary"
            name="intent"
            value="edit"
            disabled={pending}
          >
            Change details
          </button>
        </div>
      </form>
    );

  return (
    <form ref={form} action={action} className="space-y-4">
      {fields.map(({ name, label, hint, type, autoComplete, optional }) => {
        const error = state.errors[name];
        const described = [hint && `${name}-hint`, error && `${name}-error`]
          .filter(Boolean)
          .join(" ");
        return (
          <div key={name} className="space-y-1">
            <label className="form-label" htmlFor={name}>
              {label}
            </label>
            <input
              id={name}
              className="field"
              name={name}
              type={type ?? "text"}
              autoComplete={autoComplete}
              defaultValue={values[name]}
              maxLength={maxLengths[name]}
              required={!optional}
              aria-invalid={error ? true : undefined}
              aria-describedby={described || undefined}
            />
            {hint && (
              <p id={`${name}-hint`} className="text-sm text-ink-mute">
                {hint}
              </p>
            )}
            {error && (
              <p id={`${name}-error`} className="text-sm text-danger">
                {error}
              </p>
            )}
          </div>
        );
      })}
      <button className="btn" name="intent" value="review" disabled={pending}>
        Continue
      </button>
    </form>
  );
}
