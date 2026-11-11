"use client";

import { useState } from "react";
import { LibraryCard } from "@/lib/types";

function formatUsd(value: number): string {
  return value.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}

export function ForSaleInfo({ card, onUpdate }: { card: LibraryCard; onUpdate: (card: LibraryCard) => void }) {
  const [editing, setEditing] = useState(false);
  const [price, setPrice] = useState(card.askingPrice != null ? String(card.askingPrice) : String(card.valuation.estimate));
  const [saving, setSaving] = useState(false);

  async function patch(body: Record<string, unknown>) {
    setSaving(true);
    try {
      const res = await fetch(`/api/library/${card.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (data.card) onUpdate(data.card);
      return data.card;
    } finally {
      setSaving(false);
    }
  }

  async function save() {
    const saved = await patch({ isForSale: true, askingPrice: price.trim() ? Number(price) : null });
    if (saved) setEditing(false);
  }

  async function unlist() {
    await patch({ isForSale: false });
  }

  // Doesn't make sense to list something already sold — the Sold toggle
  // already clears this flag when a card's marked sold, but hide the control
  // too in case the two ever get out of sync.
  if (card.isSold) return null;

  if (editing) {
    return (
      <div className="rounded-xl border border-border bg-surface p-4 space-y-3 text-sm">
        <label className="flex flex-col gap-1 max-w-[200px]">
          Asking Price
          <input
            type="number"
            min="0"
            step="0.01"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="e.g. 50.00"
            className="px-2.5 py-1.5 rounded-md bg-surface-2 border border-border focus:border-accent-2 outline-none"
          />
        </label>
        <div className="flex gap-2">
          <button
            onClick={() => setEditing(false)}
            disabled={saving}
            className="px-3 py-1.5 rounded-md border border-border text-muted hover:text-foreground transition-colors disabled:opacity-40"
          >
            Cancel
          </button>
          <button
            onClick={save}
            disabled={saving}
            className="px-3 py-1.5 rounded-md bg-brand text-white hover:opacity-90 transition-opacity disabled:opacity-40"
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    );
  }

  if (!card.isForSale) {
    return (
      <button onClick={() => setEditing(true)} className="block text-sm text-muted hover:text-foreground transition-colors text-left">
        + List this card for sale
      </button>
    );
  }

  return (
    <div className="rounded-xl border border-border bg-surface p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
      <div className="text-muted">
        <span className="text-foreground font-medium">FOR SALE</span>
        {typeof card.askingPrice === "number" && (
          <>
            {" — "}
            <span className="text-foreground font-medium">{formatUsd(card.askingPrice)}</span>
          </>
        )}
      </div>
      <div className="flex items-center gap-3">
        <button onClick={() => setEditing(true)} disabled={saving} className="text-xs text-muted hover:text-foreground transition-colors">
          Edit
        </button>
        <button onClick={unlist} disabled={saving} className="text-xs text-muted hover:text-down transition-colors">
          Unlist
        </button>
      </div>
    </div>
  );
}
