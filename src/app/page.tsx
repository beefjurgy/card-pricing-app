"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { LibraryCard } from "@/lib/types";
import { CardTile } from "@/components/CardTile";
import { LandingPage } from "@/components/LandingPage";
import { isSortOption, SORT_LABELS, SortOption, sortCards } from "@/lib/librarySort";
import { ALL_SPORTS, isNumberedCard, isPatchCard } from "@/lib/cardFilters";

// Matches against the fields someone would actually type to find a card —
// player is the common case, but brand/set/year/parallel let a query like
// "prizm" or "2024" narrow things down too.
function cardMatchesSearch(card: LibraryCard, query: string): boolean {
  const haystack = `${card.player} ${card.brand} ${card.setName} ${card.year} ${card.parallel}`.toLowerCase();
  return haystack.includes(query);
}

export default function LibraryPage() {
  return (
    <Suspense>
      <LibraryPageInner />
    </Suspense>
  );
}

function LibraryPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: session, status } = useSession();
  const isOwner = Boolean(session?.user?.id);

  const [cards, setCards] = useState<LibraryCard[] | null>(null);
  const [error, setError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // Filter/sort state is mirrored into the URL (see the effect below) so
  // that navigating away and back — via the card page's "← Nukes" button,
  // or a plain browser back — restores the exact same filtered/sorted view
  // instead of resetting to the unfiltered library. Read once on mount as
  // the initial value; genuinely new navigations to "/" with no params
  // still land on a clean, unfiltered "All" view.
  const initialSort = searchParams.get("sort");
  const [sortBy, setSortBy] = useState<SortOption>(isSortOption(initialSort) ? initialSort : "value-high");
  const [sportFilter, setSportFilter] = useState<string | null>(searchParams.get("sport"));
  const [gradedOnly, setGradedOnly] = useState(searchParams.get("graded") === "1");
  const [autoOnly, setAutoOnly] = useState(searchParams.get("auto") === "1");
  const [patchOnly, setPatchOnly] = useState(searchParams.get("patch") === "1");
  const [numberedOnly, setNumberedOnly] = useState(searchParams.get("numbered") === "1");
  const [featuredOnly, setFeaturedOnly] = useState(searchParams.get("featured") === "1");
  const [soldOnly, setSoldOnly] = useState(searchParams.get("sold") === "1");
  const [forSaleOnly, setForSaleOnly] = useState(searchParams.get("forSale") === "1");
  // Owned by the persistent header search bar (GlobalSearch), not local
  // state here — derived live from the URL so typing there re-filters this
  // page without needing a shared context or a full remount.
  const searchQuery = searchParams.get("q") ?? "";

  // A bare "/" visit (no filters in the URL at all) opens straight to
  // Featured, if any cards have been marked — deferred until the cards
  // themselves first load (see the fetch effect below), since isFeatured
  // now lives on the card record itself rather than being knowable ahead
  // of the fetch. Runs only on that first load, not on every subsequent
  // cards refresh — otherwise toggling a star while "All" is explicitly
  // selected would keep jumping back to Featured. Any URL that already
  // carries an explicit filter (a restored view via back-navigation, or
  // one clicked this session) is left alone.
  const appliedDefaultRef = useRef(false);
  useEffect(() => {
    // A logged-out visitor sees the landing page, not this filtered grid —
    // none of this filter/URL state is relevant until they're signed in.
    if (!isOwner || !cards || appliedDefaultRef.current) return;
    appliedDefaultRef.current = true;
    const hasAnyFilter =
      searchParams.get("sport") ||
      searchParams.get("graded") ||
      searchParams.get("auto") ||
      searchParams.get("patch") ||
      searchParams.get("numbered") ||
      searchParams.get("featured") ||
      searchParams.get("sold") ||
      searchParams.get("forSale") ||
      searchParams.get("q");
    if (!hasAnyFilter && cards.some((c) => c.isFeatured)) setFeaturedOnly(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards]);

  useEffect(() => {
    if (!isOwner) return;
    const params = new URLSearchParams();
    if (sortBy !== "value-high") params.set("sort", sortBy);
    if (sportFilter) params.set("sport", sportFilter);
    if (gradedOnly) params.set("graded", "1");
    if (autoOnly) params.set("auto", "1");
    if (patchOnly) params.set("patch", "1");
    if (numberedOnly) params.set("numbered", "1");
    if (featuredOnly) params.set("featured", "1");
    if (soldOnly) params.set("sold", "1");
    if (forSaleOnly) params.set("forSale", "1");
    if (searchQuery.trim()) params.set("q", searchQuery.trim());
    const query = params.toString();
    router.replace(query ? `/?${query}` : "/", { scroll: false });
  }, [isOwner, sortBy, sportFilter, gradedOnly, autoOnly, patchOnly, numberedOnly, featuredOnly, soldOnly, forSaleOnly, searchQuery, router]);

  useEffect(() => {
    fetch("/api/library")
      .then((r) => {
        if (!r.ok) throw new Error(`Request failed: ${r.status}`);
        return r.json();
      })
      .then((data) => {
        setCards(data.cards);
        setError(false);
      })
      .catch(() => setError(true));
  }, [reloadKey]);

  // Seeded from every supported sport at 0 so the pill row always shows the
  // full category list, not just whichever sports the user happens to have
  // cards in yet.
  const sportCounts = useMemo(() => {
    if (!cards) return [];
    const counts = new Map<string, number>(ALL_SPORTS.map((s) => [s, 0]));
    for (const c of cards) counts.set(c.sport, (counts.get(c.sport) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [cards]);

  // Sport narrows first, then Graded/Auto layer on top of that — the pill
  // counts for those two reflect the sport-filtered set so they stay
  // meaningful whichever sport tab is active.
  const sportFilteredCards = useMemo(() => {
    if (!cards) return [];
    return sportFilter ? cards.filter((c) => c.sport === sportFilter) : cards;
  }, [cards, sportFilter]);

  const gradedCount = sportFilteredCards.filter((c) => c.gradingCompany && c.grade).length;
  const autoCount = sportFilteredCards.filter((c) => c.isAutograph).length;
  const patchCount = sportFilteredCards.filter(isPatchCard).length;
  const numberedCount = sportFilteredCards.filter(isNumberedCard).length;
  const featuredCount = sportFilteredCards.filter((c) => c.isFeatured).length;
  const soldCount = sportFilteredCards.filter((c) => c.isSold).length;
  const forSaleCount = sportFilteredCards.filter((c) => c.isForSale).length;

  const filteredCards = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    // A search should look across the whole collection, not just whatever
    // sport tab or category pill happens to be active — finding a specific
    // card shouldn't require clearing filters set up for browsing first.
    if (query) return (cards ?? []).filter((c) => cardMatchesSearch(c, query));
    return sportFilteredCards.filter((c) => {
      if (gradedOnly && !(c.gradingCompany && c.grade)) return false;
      if (autoOnly && !c.isAutograph) return false;
      if (patchOnly && !isPatchCard(c)) return false;
      if (numberedOnly && !isNumberedCard(c)) return false;
      if (featuredOnly && !c.isFeatured) return false;
      if (soldOnly && !c.isSold) return false;
      if (forSaleOnly && !c.isForSale) return false;
      return true;
    });
  }, [cards, sportFilteredCards, gradedOnly, autoOnly, patchOnly, numberedOnly, featuredOnly, soldOnly, forSaleOnly, searchQuery]);

  function handleFeaturedChange(id: string, isFeatured: boolean) {
    setCards((prev) => (prev ? prev.map((c) => (c.id === id ? { ...c, isFeatured } : c)) : prev));
  }

  function handleCardUpdate(updated: LibraryCard) {
    setCards((prev) => (prev ? prev.map((c) => (c.id === updated.id ? updated : c)) : prev));
  }

  // A sold card no longer belongs to the live collection's value — it's
  // already been turned into cash, which the portfolio page's realized-sales
  // section tracks separately. Excluded here regardless of which pill is
  // active, including the Sold pill itself (viewing just your sold cards
  // isn't meant to show a "current value" total for them).
  const unsoldFilteredCards = filteredCards.filter((c) => !c.isSold);
  const totalValue = unsoldFilteredCards.reduce((sum, c) => sum + c.valuation.estimate, 0);
  const sortedCards = useMemo(() => sortCards(filteredCards, sortBy), [filteredCards, sortBy]);

  // Only cards with a recorded purchase price count toward the overall
  // gain/loss — mixing in cards with no known cost basis would make the
  // percentage meaningless, same reasoning as the per-card figure.
  const costBasisCards = unsoldFilteredCards.filter(
    (c): c is LibraryCard & { purchasePrice: number } => typeof c.purchasePrice === "number"
  );
  const totalPaid = costBasisCards.reduce((sum, c) => sum + c.purchasePrice, 0);
  const totalPaidValue = costBasisCards.reduce((sum, c) => sum + c.valuation.estimate, 0);
  const overallDiff = totalPaidValue - totalPaid;
  const overallPositive = overallDiff >= 0;
  const overallPct = totalPaid > 0 ? Math.round((overallDiff / totalPaid) * 1000) / 10 : null;

  if (status === "loading") return null;
  if (!isOwner) return <LandingPage cards={cards} />;

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 py-8">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">My Collection</h1>
          <p className="text-muted text-sm mt-1">
            {cards ? `${filteredCards.length} card${filteredCards.length === 1 ? "" : "s"}` : "Loading…"}
            {cards && filteredCards.length > 0 && isOwner && (
              <>
                {" "}
                · Est. total value{" "}
                <Link href="/portfolio" className="hover:underline">
                  <span className="text-accent font-medium">
                    {totalValue.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 })}
                  </span>
                </Link>
                {overallPct !== null && (
                  <>
                    {" "}
                    ·{" "}
                    <Link href="/portfolio" className="hover:underline">
                      <span className={`font-medium ${overallPositive ? "text-up" : "text-down"}`}>
                        {overallPositive ? "+" : ""}
                        {overallDiff.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 })} (
                        {overallPositive ? "+" : ""}
                        {overallPct}%)
                      </span>
                    </Link>
                  </>
                )}
              </>
            )}
          </p>
        </div>
        {cards && cards.length > 0 && (
          <a
            href="/api/export-library"
            className="shrink-0 text-xs px-3 py-1.5 rounded-md border border-border text-muted hover:bg-surface-2 hover:text-foreground transition-colors whitespace-nowrap"
          >
            ⬇ Export CSV
          </a>
        )}
      </div>

      {cards && cards.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <button
            onClick={() => setSportFilter(null)}
            className={`px-3 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors ${
              sportFilter === null ? "bg-brand text-white" : "bg-surface-2 text-muted hover:text-foreground"
            }`}
          >
            All ({cards.length})
          </button>
          {sportCounts.map(([sport, count]) => (
            <button
              key={sport}
              onClick={() => setSportFilter(sport)}
              className={`px-3 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors ${
                sportFilter === sport ? "bg-brand text-white" : "bg-surface-2 text-muted hover:text-foreground"
              }`}
            >
              {sport} ({count})
            </button>
          ))}

          <span className="w-px self-stretch bg-border mx-1" />

          <button
            onClick={() => setFeaturedOnly((v) => !v)}
            title="Cards you've starred as Featured — open a card and click the star to add one"
            className={`px-3 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors ${
              featuredOnly ? "bg-brand text-white" : "bg-surface-2 text-muted hover:text-foreground"
            }`}
          >
            ⭐ Featured ({featuredCount})
          </button>

          <button
            onClick={() => setGradedOnly((v) => !v)}
            className={`px-3 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors ${
              gradedOnly ? "bg-brand text-white" : "bg-surface-2 text-muted hover:text-foreground"
            }`}
          >
            Slabs ({gradedCount})
          </button>
          <button
            onClick={() => setAutoOnly((v) => !v)}
            className={`px-3 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors ${
              autoOnly ? "bg-brand text-white" : "bg-surface-2 text-muted hover:text-foreground"
            }`}
          >
            ✍️ Auto ({autoCount})
          </button>
          <button
            onClick={() => setPatchOnly((v) => !v)}
            className={`px-3 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors ${
              patchOnly ? "bg-brand text-white" : "bg-surface-2 text-muted hover:text-foreground"
            }`}
          >
            🧵 Patch ({patchCount})
          </button>
          <button
            onClick={() => setNumberedOnly((v) => !v)}
            className={`px-3 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors ${
              numberedOnly ? "bg-brand text-white" : "bg-surface-2 text-muted hover:text-foreground"
            }`}
          >
            🔢 Numbered ({numberedCount})
          </button>
          <button
            onClick={() => setSoldOnly((v) => !v)}
            className={`px-3 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors ${
              soldOnly ? "bg-brand text-white" : "bg-surface-2 text-muted hover:text-foreground"
            }`}
          >
            💸 Sold ({soldCount})
          </button>
          <button
            onClick={() => setForSaleOnly((v) => !v)}
            className={`px-3 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors ${
              forSaleOnly ? "bg-brand text-white" : "bg-surface-2 text-muted hover:text-foreground"
            }`}
          >
            🏷️ For Sale ({forSaleCount})
          </button>
        </div>
      )}

      {cards && cards.length > 1 && (
        <div className="flex justify-end mb-8">
          <label className="flex items-center gap-2 text-sm text-muted whitespace-nowrap">
            Sort by
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="px-2.5 py-1.5 rounded-md bg-surface-2 border border-border text-foreground focus:border-accent-2 outline-none"
            >
              {(Object.keys(SORT_LABELS) as SortOption[]).map((key) => (
                <option key={key} value={key}>
                  {SORT_LABELS[key]}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-down/40 bg-down/10 p-12 text-center">
          <p className="text-4xl mb-3">⚠️</p>
          <p className="text-lg font-medium mb-1">Couldn&apos;t load your nukes</p>
          <p className="text-muted text-sm mb-5">There was a problem reaching the server. Your cards are still safe.</p>
          <button
            onClick={() => setReloadKey((k) => k + 1)}
            className="px-4 py-2 rounded-md bg-down/90 text-white font-medium hover:bg-down transition-colors text-sm"
          >
            Try Again
          </button>
        </div>
      )}

      {!error && cards && cards.length === 0 && (
        <div className="rounded-xl border border-dashed border-border bg-surface p-12 text-center">
          <p className="text-4xl mb-3">🃏</p>
          <p className="text-lg font-medium mb-1">Your nukes are empty</p>
          <p className="text-muted text-sm mb-5">Scan your first card to get a value estimate and recent sales.</p>
          <Link
            href="/scan"
            className="inline-block px-4 py-2 rounded-md bg-brand text-white font-medium hover:opacity-90 transition-opacity text-sm"
          >
            Add a Card
          </Link>
        </div>
      )}

      {cards && cards.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {sortedCards.map((card) => (
            <CardTile key={card.id} card={card} sortBy={sortBy} onFeaturedChange={handleFeaturedChange} onCardUpdate={handleCardUpdate} />
          ))}
        </div>
      )}
    </div>
  );
}
