"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { pollDelay, type ChatView } from "@/lib/custom-chat-rules";

/**
 * Keeps a chat current while the tab is visible and marks it read once it is on
 * the screen. `url` answers GET with the view, `readUrl` takes the mark.
 */
export function useChat(url: string, readUrl: string, initial: ChatView) {
  const [view, setView] = useState(initial);
  const poll = useRef(() => {});

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    let turn = 0;
    let gone = false;

    async function tick() {
      clearTimeout(timer);
      if (gone || document.visibilityState !== "visible") return;
      const own = ++turn;
      let next: ChatView | null = null;
      try {
        const response = await fetch(url, { cache: "no-store" });
        // Signed out or removed: asking again cannot help.
        if (response.status === 401 || response.status === 404) gone = true;
        if (response.ok) next = (await response.json()) as ChatView;
      } catch {
        // Offline, tried again below.
      }
      // A later call has taken over.
      if (own !== turn) return;
      failures = next ? 0 : failures + 1;
      if (next) setView(next);
      if (!gone) timer = setTimeout(tick, pollDelay(failures));
    }

    function visibility() {
      if (document.visibilityState === "visible") void tick();
      else clearTimeout(timer);
    }

    poll.current = () => void tick();
    timer = setTimeout(tick, pollDelay(0));
    document.addEventListener("visibilitychange", visibility);
    return () => {
      gone = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [url]);

  // An effect only runs in a shown page, never for a prefetch.
  const upTo = view.messages.at(-1)?.at ?? new Date(0).toISOString();
  const status = view.status;
  useEffect(() => {
    let done = false;
    function mark() {
      if (done || document.visibilityState !== "visible") return;
      done = true;
      void fetch(readUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ upTo }),
      }).catch(() => {});
    }
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => document.removeEventListener("visibilitychange", mark);
  }, [readUrl, upTo, status]);

  const refresh = useCallback(() => poll.current(), []);
  return { view, refresh };
}
