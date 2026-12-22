/**
 * Content of the error pages. No data access and no providers, so it also
 * works when the root layout itself failed. Shows nothing about the cause.
 */
export function ErrorView({ retry }: { retry: () => void }) {
  return (
    <main className="notfound wrap">
      <h1>Something went wrong</h1>
      <p className="text-ink-mute">
        We could not load this page. Please try again in a moment.
      </p>
      <div className="notfound-actions">
        <button type="button" className="btn" onClick={() => retry()}>
          Try again
        </button>
        {/* A full page load, so no broken client state survives. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="btn-secondary">
          Back to the shop
        </a>
      </div>
    </main>
  );
}
