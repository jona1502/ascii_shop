"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import {
  productStatuses,
  sceneLimits,
  statusLabels,
  type SceneStatus,
} from "@/lib/catalog-admin";
import { metaDescriptionLength } from "@/lib/description";
import { adminApi } from "./admin-api";
import type { SceneFormValues } from "./admin-scene-values";

type Option = { slug: string; name: string };

function Field({
  label,
  hint,
  error,
  id,
  children,
}: {
  label: string;
  hint?: ReactNode;
  error?: string;
  id: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="form-label">
        {label}
      </label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-ink-mute">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * Create and edit form for a scene. The slug is typed once on create and
 * shown read-only afterwards: orders refer to it.
 */
export function SceneForm({
  mode,
  initial,
  categories,
  primaries,
  fileCount,
}: {
  mode: "create" | "edit";
  initial: SceneFormValues;
  categories: Option[];
  /** Scenes that can be the primary scene of this one. */
  primaries: Option[];
  fileCount: number;
}) {
  const router = useRouter();
  const [values, setValues] = useState(initial);
  // Follow the server: after a save, or when the scene changed elsewhere
  // (archived below), the form shows the stored values again.
  const stored = JSON.stringify(initial);
  const [shown, setShown] = useState(stored);
  if (shown !== stored) {
    setShown(stored);
    setValues(initial);
  }
  const [busy, setBusy] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState("");
  const [saved, setSaved] = useState(false);
  const [notice, setNotice] = useState("");
  const create = mode === "create";

  const set = <K extends keyof SceneFormValues>(
    key: K,
    value: SceneFormValues[K],
  ) => {
    setValues((current) => ({ ...current, [key]: value }));
    setSaved(false);
  };
  const hinted = new Set(["slug", "description", "status", "sortOrder", "groupName"]);
  const props = (key: string) => ({
    id: key,
    "aria-invalid": fields[key] ? true : undefined,
    "aria-describedby":
      [hinted.has(key) && `${key}-hint`, fields[key] && `${key}-error`]
        .filter(Boolean)
        .join(" ") || undefined,
  });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFields({});
    setFailure("");
    setSaved(false);
    setNotice("");
    const { slug, ...rest } = values;
    const result = create
      ? await adminApi<{ slug: string }>("POST", "/api/admin/catalog/scenes", {
          slug,
          ...rest,
        })
      : await adminApi<{ notice: string | null }>(
          "PATCH",
          `/api/admin/catalog/scenes/${slug}`,
          rest,
        );
    setBusy(false);
    if (!result.ok) {
      setFields(result.fields ?? {});
      setFailure(result.error);
      return;
    }
    if (create) {
      router.push(`/admin/catalog/${(result.data as { slug: string }).slug}`);
    } else {
      setSaved(true);
      setNotice((result.data as { notice?: string | null }).notice ?? "");
      router.refresh();
    }
  }

  return (
    <form onSubmit={submit} className="max-w-2xl space-y-6" noValidate>
      <Field
        label="Slug"
        id="slug"
        error={fields.slug}
        hint={
          create
            ? "Lowercase letters, digits and underscores. It is the address and the file folder of the scene and cannot be changed later."
            : "The slug cannot be changed because orders refer to it."
        }
      >
        {create ? (
          <input
            {...props("slug")}
            className="field font-mono"
            value={values.slug}
            onChange={(event) => set("slug", event.target.value)}
            autoComplete="off"
            spellCheck={false}
            maxLength={64}
            required
          />
        ) : (
          <input
            {...props("slug")}
            className="field bg-surface font-mono"
            value={values.slug}
            readOnly
          />
        )}
      </Field>

      <Field label="Name" id="name" error={fields.name}>
        <input
          {...props("name")}
          className="field"
          value={values.name}
          onChange={(event) => set("name", event.target.value)}
          maxLength={120}
          required
        />
      </Field>

      <Field
        label="Description"
        id="description"
        error={fields.description}
        hint={`A blank line starts a new paragraph. Up to ${sceneLimits.description} characters; search results show about the first ${metaDescriptionLength}.`}
      >
        <textarea
          {...props("description")}
          className="field h-auto min-h-28 py-2"
          value={values.description}
          onChange={(event) => set("description", event.target.value)}
          maxLength={sceneLimits.description}
        />
      </Field>

      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="Category" id="category" error={fields.category}>
          <select
            {...props("category")}
            className="field"
            value={values.category}
            onChange={(event) => set("category", event.target.value)}
            required
          >
            <option value="" disabled>
              Pick a category
            </option>
            {categories.map((category) => (
              <option key={category.slug} value={category.slug}>
                {category.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Price (EUR)" id="price" error={fields.price}>
          <input
            {...props("price")}
            className="field tabular-nums"
            value={values.price}
            onChange={(event) => set("price", event.target.value)}
            inputMode="decimal"
            placeholder="3.00"
            autoComplete="off"
            required
          />
        </Field>
        <Field
          label="Status"
          id="status"
          error={fields.status}
          hint={
            <>
              Live needs a price above 0 and at least one file (
              {fileCount === 1 ? "1 file" : `${fileCount} files`} now). Coming
              soon is listed but cannot be bought. Draft and archived scenes
              are hidden.
            </>
          }
        >
          <select
            {...props("status")}
            className="field"
            value={values.status}
            onChange={(event) => set("status", event.target.value as SceneStatus)}
          >
            {productStatuses.map((status) => (
              <option key={status} value={status}>
                {statusLabels[status]}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Sort order"
          id="sortOrder"
          error={fields.sortOrder}
          hint="Lower numbers come first. Empty puts a new scene last."
        >
          <input
            {...props("sortOrder")}
            className="field tabular-nums"
            value={values.sortOrder}
            onChange={(event) => set("sortOrder", event.target.value)}
            inputMode="numeric"
            placeholder="Last"
            autoComplete="off"
          />
        </Field>
      </div>

      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          className="mt-1 size-4 accent-action"
          checked={values.featured}
          onChange={(event) => set("featured", event.target.checked)}
        />
        <span>
          <span className="font-medium">Featured</span>
          <span className="block text-ink-mute">
            Shown in the Popular list. The first featured live scene is the
            link in the home page hero.
          </span>
        </span>
      </label>

      <fieldset className="space-y-6 rounded-md bg-surface p-6">
        <legend className="px-1 text-sm font-medium">Variant group</legend>
        <p className="text-sm text-ink-mute">
          A group shows one card and a switch on the page of its primary scene
          (for example Cologne with Night and Day). Give the primary scene a
          group name and label. Variants pick the primary scene and need a
          label.
        </p>
        <div className="grid gap-6 sm:grid-cols-2">
          <Field label="Primary scene" id="primary" error={fields.primary}>
            <select
              {...props("primary")}
              className="field"
              value={values.primary}
              onChange={(event) => set("primary", event.target.value)}
            >
              <option value="">None (this is a normal or primary scene)</option>
              {primaries.map((option) => (
                <option key={option.slug} value={option.slug}>
                  {option.name} ({option.slug})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Variant label" id="variantLabel" error={fields.variantLabel}>
            <input
              {...props("variantLabel")}
              className="field"
              value={values.variantLabel}
              onChange={(event) => set("variantLabel", event.target.value)}
              placeholder="Night"
              maxLength={40}
            />
          </Field>
          <Field
            label="Group name"
            id="groupName"
            error={fields.groupName}
            hint="Shown on the card of the group. Set it on the primary scene."
          >
            <input
              {...props("groupName")}
              className="field"
              value={values.groupName}
              onChange={(event) => set("groupName", event.target.value)}
              maxLength={80}
            />
          </Field>
        </div>
      </fieldset>

      {failure && Object.keys(fields).length === 0 && (
        <p role="alert" className="text-sm text-danger">
          {failure}
        </p>
      )}
      {saved && (
        <p role="status" className="text-sm text-success">
          Saved.
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm text-ink-mute">
          {notice}
        </p>
      )}
      <button type="submit" className="btn" disabled={busy}>
        {busy ? "Saving…" : create ? "Create scene" : "Save changes"}
      </button>
    </form>
  );
}
