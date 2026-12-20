import { adminRoute } from "@/lib/admin-action";
import { loadSettings, saveSettings } from "@/lib/settings";
import { validateSettingsInput } from "@/lib/settings-rules";

export const dynamic = "force-dynamic";

export const GET = adminRoute(async () => ({ settings: await loadSettings() }));

export const PUT = adminRoute(async ({ body, admin, audit }) => {
  const input = validateSettingsInput(body);
  if (!input.ok) return Response.json({ error: input.error }, { status: 400 });
  const { after } = await saveSettings(
    input.value,
    admin.id,
    async (before, next, tx) => {
      await audit(
        {
          action: "settings.update",
          targetType: "Setting",
          before,
          after: next,
        },
        tx,
      );
    },
  );
  return { settings: after };
});
