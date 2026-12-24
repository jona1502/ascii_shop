"use client";

import Link from "next/link";
import { useState } from "react";
import type { PreviewMedia } from "@/lib/preview-files";
import { AsciiCity } from "./ascii-city";
import { Preview } from "./preview";

const caption =
  "absolute bottom-3 rounded-sm bg-surface px-2 font-mono text-xs";

/**
 * The picture beside the sign-in forms: a scene of the shop, or the ASCII city
 * where there is none. Decoration, apart from the link to the scene.
 */
export function AuthArt({
  scene,
}: {
  scene?: {
    name: string;
    href: string;
    large: PreviewMedia;
    strip: PreviewMedia;
  };
}) {
  const [failed, setFailed] = useState(false);
  if (!scene || failed)
    return (
      <div aria-hidden="true">
        <AsciiCity className="absolute inset-0" />
        <span className={`${caption} right-4 text-ink-mute`}>night_city.txt</span>
      </div>
    );
  const lose = () => setFailed(true);
  return (
    <>
      {/* The one that is not displayed loads neither picture nor video. */}
      <div aria-hidden="true">
        <div className="auth-strip absolute inset-0 lg:hidden">
          <Preview media={scene.strip} sizes="100vw" onMissing={lose} />
        </div>
        <div className="absolute inset-0 hidden lg:block">
          <Preview
            media={scene.large}
            format="quadrat"
            sizes="54vw"
            onMissing={lose}
          />
        </div>
      </div>
      <Link
        href={scene.href}
        // The previews are marked bottom right.
        className={`${caption} left-4 inline-flex min-h-6 items-center text-ink`}
      >
        {scene.name}
      </Link>
    </>
  );
}
