"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { categoryLimits } from "@/lib/category-rules";
import { adminApi } from "./admin-api";

export type CategoryFormValues = {
  slug: string;
  name: string;
  description: string;
  hidden: boolean;
  coverScene: string;
};

function FieldError({ id, error }: { id: string; error?: string }) {
  if (!error) return null;
  return (
    <p id={`${id}-error`} role="alert" className="text-sm text-danger">
      {error}
    </p>
  );
}

/**
 * Create and edit form for a category. The slug is typed once on create and
 * shown read-only afterwards: it is part of public addresses.
 */
export function CategoryForm({
  mode,
  initial,
  scenes,
}: {
  mode: "create" | "edit";
  initial: CategoryFormValues;
  /** Scenes of this category that can be its cover. */
  scenes: { slug: string; name: string }[];
}) {
  const router = useRouter();
  const create = mode === "create";
  const [values, setValues] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState("");
  const [saved, setSaved] = useState(false);

  function set<K extends keyof CategoryFormValues>(
    key: K,
    value: CategoryFormValues[K],
  ) {
    setValues((current) => ({ ...current, [key]: value }));
    setSaved(false);
  }

  const props = (id: keyof CategoryFormValues, hint = false) => ({
    id,
    name: id,
    "aria-invalid": fields[id] ? true : undefined,
    "aria-describedby":
      [hint && `${id}-hint`, fields[id] && `${id}-error`]
        .filter(Boolean)
        .join(" ") || undefined,
  });

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFields({});
    setFailure("");
    setSaved(false);
    const result = await adminApi(
      create ? "POST" : "PATCH",
      create
        ? "/api/admin/categories"
        : `/api/admin/categories/${initial.slug}`,
      values,
    );
    setBusy(false);
    if (!result.ok) {
      setFields(result.fields ?? {});
      setFailure(result.error);
      return;
    }
    if (create) router.push(`/admin/categories/${values.slug}`);
    else setSaved(true);
    router.refresh();
  }

  return (
    <form className="max-w-2xl space-y-5" onSubmit={submit} noValidate>
      <div className="space-y-1">
        <label htmlFor="name" className="form-label">
          Name
        </label>
        <input
          {...props("name")}
          className="field"
          value={values.name}
          onChange={(event) => set("name", event.target.value)}
          maxLength={categoryLimits.name}
        />
        <FieldError id="name" error={fields.name} />
      </div>
      <div className="space-y-1">
        <label htmlFor="slug" className="form-label">
          Slug
        </label>
        <input
          {...props("slug", true)}
          className="field font-mono read-only:bg-surface"
          value={values.slug}
          readOnly={!create}
          onChange={(event) => set("slug", event.target.value)}
          maxLength={categoryLimits.slug}
          autoCapitalize="none"
          spellCheck={false}
        />
        <p id="slug-hint" className="text-sm text-ink-mute">
          {create
            ? "The address /category/<slug>. It cannot be changed later."
            : `The address /category/${initial.slug}. It cannot be changed.`}
        </p>
        <FieldError id="slug" error={fields.slug} />
      </div>
      <div className="space-y-1">
        <label htmlFor="description" className="form-label">
          Description
        </label>
        <textarea
          {...props("description", true)}
          className="field h-auto py-2"
          rows={3}
          value={values.description}
          onChange={(event) => set("description", event.target.value)}
          maxLength={categoryLimits.description}
        />
        <p id="description-hint" className="text-sm text-ink-mute">
          Optional. Shown on the category page.
        </p>
        <FieldError id="description" error={fields.description} />
      </div>
      {!create && (
        <div className="space-y-1">
          <label htmlFor="coverScene" className="form-label">
            Cover
          </label>
          <select
            {...props("coverScene", true)}
            className="field"
            value={values.coverScene}
            onChange={(event) => set("coverScene", event.target.value)}
          >
            <option value="">First scene of the category</option>
            {scenes.map((scene) => (
              <option key={scene.slug} value={scene.slug}>
                {scene.name} ({scene.slug})
              </option>
            ))}
          </select>
          <p id="coverScene-hint" className="text-sm text-ink-mute">
            The preview of this scene is the picture on the home page.
          </p>
          <FieldError id="coverScene" error={fields.coverScene} />
        </div>
      )}
      <div className="space-y-1">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            {...props("hidden", true)}
            type="checkbox"
            checked={values.hidden}
            onChange={(event) => set("hidden", event.target.checked)}
          />
          Hidden
        </label>
        <p id="hidden-hint" className="text-sm text-ink-mute">
          Takes the category out of the navbar, the home page and the sitemap,
          and its page answers 404. Its scenes stay visible and on sale; archive
          a scene to stop selling it.
        </p>
        <FieldError id="hidden" error={fields.hidden} />
      </div>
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
      <button type="submit" className="btn" disabled={busy}>
        {busy ? "Saving…" : create ? "Create category" : "Save changes"}
      </button>
    </form>
  );
}
