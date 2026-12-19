"use client";

import { useEffect, useState } from "react";

export function Toast({ message }: { message: string }) {
  return message ? <VisibleToast key={message} message={message} /> : null;
}

function VisibleToast({ message }: { message: string }) {
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setExpired(true), 4000);
    return () => clearTimeout(timer);
  }, []);
  return expired ? null : (
    <div role="status" className="toast">
      {message}
    </div>
  );
}
