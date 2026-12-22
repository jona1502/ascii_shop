"use client";

import { ErrorView } from "@/components/error-view";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return <ErrorView retry={retry} />;
}
