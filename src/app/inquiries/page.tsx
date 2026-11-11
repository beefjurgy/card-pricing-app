"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import Image from "next/image";
import { InquiryThread } from "@/components/InquiryThread";

interface ThreadSummary {
  cardId: string;
  cardPlayer: string;
  cardImageUrl: string;
  askingPrice: number | null;
  buyerId: string;
  buyerUsername: string | null;
  counterpartUsername: string | null;
  lastMessage: string;
  lastMessageAt: string;
}

function formatUsd(value: number): string {
  return value.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}

function formatDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function ThreadList({ threads, role }: { threads: ThreadSummary[]; role: "seller" | "buyer" }) {
  const [openKey, setOpenKey] = useState<string | null>(null);

  if (threads.length === 0) {
    return (
      <p className="text-sm text-muted">
        {role === "seller" ? "No one's reached out about your listings yet." : "You haven't messaged any sellers yet."}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {threads.map((t) => {
        const key = `${t.cardId}:${t.buyerId}`;
        const open = openKey === key;
        return (
          <div key={key} className="rounded-xl border border-border bg-surface overflow-hidden">
            <button onClick={() => setOpenKey(open ? null : key)} className="w-full flex items-center gap-3 p-3 text-left hover:bg-surface-2 transition-colors">
              {t.cardImageUrl ? (
                <Image src={t.cardImageUrl} alt="" width={48} height={48} className="w-12 h-12 rounded object-cover shrink-0" unoptimized />
              ) : (
                <div className="w-12 h-12 rounded bg-surface-2 shrink-0 flex items-center justify-center text-lg">🃏</div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm">
                  <span className="font-medium">{t.cardPlayer}</span>{" "}
                  <span className="text-muted">
                    {role === "seller" ? `· @${t.counterpartUsername} is asking about this` : `· you contacted @${t.counterpartUsername}`}
                  </span>
                </p>
                <p className="text-xs text-muted truncate">{t.lastMessage}</p>
              </div>
              <div className="text-right shrink-0">
                {typeof t.askingPrice === "number" && <p className="font-medium text-accent text-sm">{formatUsd(t.askingPrice)}</p>}
                <p className="text-xs text-muted">{formatDate(t.lastMessageAt)}</p>
              </div>
            </button>
            {open && (
              <div className="border-t border-border p-3">
                <Link href={`/card/${t.cardId}`} className="text-xs text-accent hover:underline">
                  View card ↗
                </Link>
                <div className="mt-3">
                  <InquiryThread cardId={t.cardId} buyerId={t.buyerId} />
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function InquiriesPage() {
  const { data: session, status } = useSession();
  const [asSeller, setAsSeller] = useState<ThreadSummary[] | null>(null);
  const [asBuyer, setAsBuyer] = useState<ThreadSummary[] | null>(null);

  useEffect(() => {
    if (!session) return;
    fetch("/api/inquiries")
      .then((r) => r.json())
      .then((data) => {
        setAsSeller(data.asSeller ?? []);
        setAsBuyer(data.asBuyer ?? []);
      })
      .catch(() => {
        setAsSeller([]);
        setAsBuyer([]);
      });
  }, [session]);

  if (status === "loading") return null;

  if (!session) {
    return (
      <div className="mx-auto max-w-md px-4 sm:px-6 py-16 text-center">
        <p className="text-muted mb-4">Sign in to see your inquiries.</p>
        <Link href="/login" className="text-accent hover:underline">
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-8">
      <h1 className="text-3xl font-bold tracking-tight">Inquiries</h1>
      <p className="text-muted text-sm mt-1">Private conversations about cards listed for sale.</p>

      <div className="mt-8">
        <p className="text-xs text-muted uppercase tracking-wide mb-3">Inquiries on Your Listings</p>
        {asSeller === null ? <p className="text-muted text-sm">Loading…</p> : <ThreadList threads={asSeller} role="seller" />}
      </div>

      <div className="mt-8">
        <p className="text-xs text-muted uppercase tracking-wide mb-3">Your Inquiries</p>
        {asBuyer === null ? <p className="text-muted text-sm">Loading…</p> : <ThreadList threads={asBuyer} role="buyer" />}
      </div>
    </div>
  );
}
