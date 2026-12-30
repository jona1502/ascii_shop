import { AdminPanel } from "@/components/admin-panel";
import { handoverBlocker, packState } from "@/lib/custom-handover";
import { customScene, type CustomOrderStatus } from "@/lib/custom-order-rules";
import { canDownload } from "@/lib/order-status";
import { DeliverButton, SendMailButton } from "./delivery-actions";

const size = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** What is in storage for this order, and the delivery of it. */
export async function Delivery({
  order,
  deliveredText,
}: {
  order: {
    id: string;
    status: CustomOrderStatus;
    order:
      | (NonNullable<Parameters<typeof handoverBlocker>[0]["order"]> & {
          id: string;
          mailedAt: Date | null;
        })
      | null;
  };
  /** "Delivered <date>.", once it is. */
  deliveredText: string | null;
}) {
  const files = await packState(order.id);
  const ready = files.every((file) => !file.problem);
  const delivered = order.status === "DELIVERED";
  const blocked = handoverBlocker(order);
  const prefix = `${customScene(order.id)}-`;
  const payment = order.order;

  return (
    <AdminPanel id="delivery-title" title="Delivery">
      {deliveredText && <p className="text-sm">{deliveredText}</p>}
      {delivered && payment && !payment.mailedAt && canDownload(payment) && (
        <>
          <p role="alert" className="text-sm text-danger">
            The download mail was not sent. The files are in the customer’s
            account all the same.
          </p>
          <SendMailButton orderId={payment.id} />
        </>
      )}
      <ul className="divide-y divide-line text-sm" aria-label="Pack files">
        {files.map((file) => (
          <li key={file.name} className="flex justify-between gap-4 py-1">
            <span className="min-w-0 break-all font-mono">
              {file.name.replace(prefix, "")}
            </span>
            <span
              className={`shrink-0 tabular-nums ${file.problem ? "text-danger" : "text-ink-mute"}`}
            >
              {file.problem ?? size(file.size ?? 0)}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-sm text-ink-mute">
        {delivered
          ? "To replace files, run this again. The customer’s downloads use the new ones at once."
          : "Upload the pack from the art repo with:"}
      </p>
      <code className="block break-all rounded-md bg-surface p-2 font-mono text-xs">
        scripts/publish-scene --private {order.id} &lt;scene&gt;
      </code>
      {!delivered && (
        <>
          {blocked && <p className="text-sm text-danger">{blocked}</p>}
          <DeliverButton
            id={order.id}
            approved={order.status === "APPROVED"}
            disabled={!ready || Boolean(blocked)}
          />
        </>
      )}
    </AdminPanel>
  );
}
