"use client";

export default function AccountError({ reset }: { reset: () => void }) {
  return (
    <main className="wrap account-main">
      <h1>Your account could not be loaded</h1>
      <p role="alert" className="text-ink-mute">
        Your purchases are safe. Please try again in a few minutes.
      </p>
      <div>
        <button type="button" className="btn-secondary" onClick={reset}>
          Try again
        </button>
      </div>
    </main>
  );
}
