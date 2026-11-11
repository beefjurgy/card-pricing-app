"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";

interface InquiryMessage {
  id: string;
  senderId: string;
  senderUsername: string | null;
  body: string;
  createdAt: string;
}

function formatDateTime(dateStr: string): string {
  return new Date(dateStr).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

// A single private thread about one card, between one buyer and the card's
// owner — reused both inline on the card page (buyer's view) and on the
// /inquiries page (either party's view, one thread expanded at a time).
export function InquiryThread({ cardId, buyerId }: { cardId: string; buyerId: string }) {
  const { data: session } = useSession();
  const [messages, setMessages] = useState<InquiryMessage[] | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);

  const threadUrl = `/api/library/${cardId}/inquiries/${buyerId}`;

  useEffect(() => {
    let cancelled = false;
    fetch(threadUrl)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setMessages(data.messages ?? []);
      })
      .catch(() => {
        if (!cancelled) setMessages([]);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadUrl]);

  async function send() {
    const trimmed = draft.trim();
    if (!trimmed || sending) return;
    setSending(true);
    try {
      const res = await fetch(threadUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: trimmed }),
      });
      const data = await res.json();
      if (data.message) {
        setMessages((prev) => [...(prev ?? []), data.message]);
        setDraft("");
      }
    } finally {
      setSending(false);
    }
  }

  if (!messages) return <p className="text-sm text-muted">Loading…</p>;

  return (
    <div className="flex flex-col gap-3">
      {messages.length === 0 ? (
        <p className="text-sm text-muted">No messages yet — say hello.</p>
      ) : (
        <div className="flex flex-col gap-2 max-h-80 overflow-y-auto">
          {messages.map((m) => {
            const mine = m.senderId === session?.user?.id;
            return (
              <div key={m.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
                <div className={`max-w-[80%] rounded-lg px-3 py-2 text-sm ${mine ? "bg-brand text-white" : "bg-surface-2"}`}>
                  {m.body}
                </div>
                <span className="text-[11px] text-muted mt-0.5">
                  {mine ? "You" : `@${m.senderUsername}`} · {formatDateTime(m.createdAt)}
                </span>
              </div>
            );
          })}
        </div>
      )}
      <div className="flex gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") send();
          }}
          placeholder="Write a message…"
          className="flex-1 px-2.5 py-1.5 rounded-md bg-surface-2 border border-border focus:border-accent-2 outline-none text-sm"
        />
        <button
          onClick={send}
          disabled={sending || !draft.trim()}
          className="px-3 py-1.5 rounded-md bg-brand text-white text-sm hover:opacity-90 transition-opacity disabled:opacity-40"
        >
          Send
        </button>
      </div>
    </div>
  );
}
