"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import { flushSync } from "react-dom";

type Props = Omit<ComponentProps<"input">, "type" | "id" | "className"> & {
  label: string;
};

/** A password input with a button that shows what is typed. */
export function PasswordField({ label, ...props }: Props) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [visible, setVisible] = useState(false);

  // Hidden again before the form is read, so that no browser remembers the
  // value as ordinary text.
  useEffect(() => {
    const form = input.current?.form;
    const hide = () => flushSync(() => setVisible(false));
    form?.addEventListener("submit", hide);
    return () => form?.removeEventListener("submit", hide);
  }, []);

  function toggle() {
    const field = input.current!;
    const { selectionStart, selectionEnd } = field;
    const typing = document.activeElement === field;
    flushSync(() => setVisible(!visible));
    // Some browsers move the cursor when the type changes.
    if (typing) field.setSelectionRange(selectionStart, selectionEnd);
  }

  return (
    <div className="form-label">
      <label id={`${id}-label`} className="block" htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        <input
          {...props}
          ref={input}
          id={id}
          className="field pr-12"
          type={visible ? "text" : "password"}
          // A shown password is still no word to correct or to capitalise.
          spellCheck={false}
          autoCapitalize="none"
          autoCorrect="off"
          // Marks the field whatever its type is at the moment.
          data-password
        />
        <button
          type="button"
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-sm text-ink-mute hover:text-ink focus-visible:-outline-offset-4"
          aria-label={visible ? "Hide password" : "Show password"}
          aria-controls={id}
          // Tells the buttons apart in a form with several password fields.
          aria-describedby={`${id}-label`}
          // The pointer must not take the focus away from the field.
          onMouseDown={(event) => event.preventDefault()}
          onClick={toggle}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            width="20"
            height="20"
            aria-hidden="true"
          >
            <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" />
            <circle cx="12" cy="12" r="3" />
            {visible && <path d="M4 4l16 16" />}
          </svg>
        </button>
      </div>
    </div>
  );
}
