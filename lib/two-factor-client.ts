/**
 * Sends the admin to the code page when an admin API asks for a current code.
 * Call it with the JSON of a failed request; after the code they are back here.
 */
export function askedForCode(data: { code?: string }) {
  if (data.code !== "TWO_FACTOR_STALE" && data.code !== "TWO_FACTOR_REQUIRED") {
    return false;
  }
  const here = window.location.pathname + window.location.search;
  // A full load on purpose: the dialog and its state must not survive.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign(`/two-factor?next=${encodeURIComponent(here)}`);
  return true;
}
