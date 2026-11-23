"use client";

import { useEffect, useState } from "react";
import { LibraryCard } from "@/lib/types";
import { CardTile } from "@/components/CardTile";
import { SectionHeading } from "@/components/SectionHeading";

interface RelatedCardsData {
  bySet: LibraryCard[];
  byPlayer: LibraryCard[];
}

function CardRow({ cards }: { cards: LibraryCard[] }) {
  return (
    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-3">
      {cards.map((c) => (
        <CardTile key={c.id} card={c} />
      ))}
    </div>
  );
}

// Both rows are scoped to the viewed card's own collection (its owner's) —
// fetched fresh per card id rather than derived from any list already on
// the page, since the detail page itself never loads the full collection.
export function RelatedCards({ cardId }: { cardId: string }) {
  const [data, setData] = useState<RelatedCardsData | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/library/${cardId}/related`)
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled) setData({ bySet: d.bySet ?? [], byPlayer: d.byPlayer ?? [] });
      })
      .catch(() => {
        if (!cancelled) setData({ bySet: [], byPlayer: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [cardId]);

  if (!data || (data.bySet.length === 0 && data.byPlayer.length === 0)) return null;

  return (
    <div className="flex flex-col gap-8">
      {data.bySet.length > 0 && (
        <div>
          <SectionHeading className="text-lg mb-3">More From This Set</SectionHeading>
          <CardRow cards={data.bySet} />
        </div>
      )}
      {data.byPlayer.length > 0 && (
        <div>
          <SectionHeading className="text-lg mb-3">More Of This Player</SectionHeading>
          <CardRow cards={data.byPlayer} />
        </div>
      )}
    </div>
  );
}
