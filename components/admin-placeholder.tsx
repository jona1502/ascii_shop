export function AdminPlaceholder({ title }: { title: string }) {
  return (
    <main className="space-y-2">
      <p className="font-mono text-sm text-ink-mute">&gt; admin</p>
      <h1>{title}</h1>
      <p className="text-ink-mute">Coming in a later step.</p>
    </main>
  );
}
