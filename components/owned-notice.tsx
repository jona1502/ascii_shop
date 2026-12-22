import Link from "next/link";

/** Warns before buying a scene twice. Buying again stays possible. */
export function OwnedNotice() {
  return (
    <p className="text-sm">
      You already own this.{" "}
      <Link className="underline underline-offset-4" href="/account">
        Go to your downloads
      </Link>
    </p>
  );
}
