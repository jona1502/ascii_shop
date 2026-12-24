import { NewSceneActions } from "@/components/admin-catalog-row-actions";
import { priceText } from "@/components/price-text";
import { listNewScenes } from "@/lib/catalog-admin-service";

/** Scenes the upload command left in storage. Renders nothing without any. */
export async function NewScenes() {
  const found = await listNewScenes();
  if (!found) return null;
  if (found.failed)
    return (
      <p className="text-sm text-ink-mute">
        Storage could not be checked for new scenes.
      </p>
    );
  if (!found.scenes.length && !found.more) return null;
  return (
    <section aria-labelledby="new-scenes" className="space-y-3">
      <h2 id="new-scenes">New scenes in storage</h2>
      <ul className="divide-y divide-line border-y border-line text-sm">
        {found.scenes.map((scene) => (
          <li
            key={scene.slug}
            className="flex flex-wrap items-center justify-between gap-3 py-3"
          >
            {"reason" in scene ? (
              <p className="min-w-0 break-words">
                <span className="font-mono text-xs">{scene.slug}</span>
                <span className="block text-danger">{scene.reason}</span>
              </p>
            ) : (
              <>
                <p className="min-w-0 break-words">
                  <span className="font-medium">{scene.name}</span>
                  <span className="block font-mono text-xs text-ink-mute">
                    {scene.slug}
                  </span>
                  <span className="text-ink-mute">
                    {scene.category} · {priceText(scene.price)} ·{" "}
                    {scene.fileCount === 1 ? "1 file" : `${scene.fileCount} files`}
                  </span>
                </p>
                <NewSceneActions
                  slug={scene.slug}
                  name={scene.name}
                  price={scene.price}
                />
              </>
            )}
          </li>
        ))}
      </ul>
      {found.more && (
        <p className="text-sm text-ink-mute">
          There are more descriptions in storage than are shown here.
        </p>
      )}
    </section>
  );
}
