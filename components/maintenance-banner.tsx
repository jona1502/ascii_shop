/** Site-wide notice shown while maintenance mode is on. */
export function MaintenanceBanner({ text }: { text: string }) {
  return (
    <div
      role="status"
      className="border-b border-line bg-surface py-2 text-center text-sm"
    >
      <p className="wrap break-words">{text}</p>
    </div>
  );
}
