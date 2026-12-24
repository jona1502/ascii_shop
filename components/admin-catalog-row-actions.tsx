"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { adminApi } from "./admin-api";

const small =
  "inline-flex h-8 min-w-8 items-center justify-center rounded-sm border border-line-strong px-2 text-sm hover:bg-surface disabled:text-ink-faint disabled:hover:bg-canvas";

/** Up and down buttons that move a scene, or a category, one step. */
export function ReorderButtons({
  slug,
  name,
  canMoveUp,
  canMoveDown,
  endpoint = "/api/admin/catalog/reorder",
}: {
  slug: string;
  name: string;
  canMoveUp: boolean;
  canMoveDown: boolean;
  endpoint?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");

  async function move(direction: "up" | "down") {
    setBusy(true);
    setFailure("");
    const result = await adminApi("POST", endpoint, {
      slug,
      direction,
    });
    setBusy(false);
    if (result.ok) router.refresh();
    else setFailure(result.error);
  }

  return (
    <span className="inline-flex gap-1">
      <button
        type="button"
        className={small}
        disabled={busy || !canMoveUp}
        onClick={() => move("up")}
        aria-label={`Move ${name} up`}
      >
        <span aria-hidden="true">↑</span>
      </button>
      <button
        type="button"
        className={small}
        disabled={busy || !canMoveDown}
        onClick={() => move("down")}
        aria-label={`Move ${name} down`}
      >
        <span aria-hidden="true">↓</span>
      </button>
      {failure && (
        <span role="alert" className="ml-2 text-sm text-danger">
          {failure}
        </span>
      )}
    </span>
  );
}

/** Switches the featured flag of a scene without opening the form. */
export function FeaturedToggle({
  slug,
  name,
  featured,
}: {
  slug: string;
  name: string;
  featured: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");

  async function toggle() {
    setBusy(true);
    setFailure("");
    const result = await adminApi(
      "PATCH",
      `/api/admin/catalog/scenes/${slug}`,
      { featured: !featured },
    );
    setBusy(false);
    if (result.ok) router.refresh();
    else setFailure(result.error);
  }

  return (
    <span>
      <button
        type="button"
        role="switch"
        aria-checked={featured}
        aria-label={`Featured: ${name}`}
        className={small}
        disabled={busy}
        onClick={toggle}
      >
        {featured ? "Yes" : "No"}
      </button>
      {failure && (
        <span role="alert" className="ml-2 text-sm text-danger">
          {failure}
        </span>
      )}
    </span>
  );
}

/** Turns a description in storage into a draft and opens its edit page. */
export function CreateDraftButton({ slug }: { slug: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");

  async function create() {
    setBusy(true);
    setFailure("");
    const result = await adminApi("POST", "/api/admin/catalog/import", {
      slug,
    });
    // Stays busy on success until the edit page is there.
    if (result.ok) return router.push(`/admin/catalog/${slug}`);
    setBusy(false);
    setFailure(result.error);
  }

  return (
    <span className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        className="btn-secondary"
        disabled={busy}
        onClick={create}
      >
        {busy ? "Creating…" : "Create draft"}
      </button>
      {failure && (
        <span role="alert" className="text-sm text-danger">
          {failure}
        </span>
      )}
    </span>
  );
}
