"use client";

import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { LibraryCard } from "@/lib/types";
import { compressImage } from "@/lib/imageCompress";

type Step = "loading" | "select" | "pairing" | "saving" | "complete";

interface Pair {
  card: LibraryCard;
  back: { file: File; previewUrl: string } | null;
}

export default function AddBacksPage() {
  const { data: session, status } = useSession();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<Step>("loading");
  const [missingBacks, setMissingBacks] = useState<LibraryCard[]>([]);
  const [pendingBacks, setPendingBacks] = useState<{ file: File; previewUrl: string }[]>([]);
  const [pairs, setPairs] = useState<Pair[]>([]);
  const [savingIndex, setSavingIndex] = useState(0);
  const [savedCount, setSavedCount] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    fetch("/api/library")
      .then((r) => r.json())
      .then((data) => {
        const cards = (data.cards ?? []) as LibraryCard[];
        setMissingBacks(cards.filter((c) => !c.backImageUrl));
        setStep("select");
      })
      .catch(() => setStep("select"));
  }, [session]);

  async function handleBacks(files: FileList | File[]) {
    setError(null);
    const compressed = await Promise.all(Array.from(files).map((file) => compressImage(file)));
    setPendingBacks((prev) => [...prev, ...compressed.map((file) => ({ file, previewUrl: URL.createObjectURL(file) }))]);
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    if (e.dataTransfer.files?.length) handleBacks(e.dataTransfer.files);
  }

  function buildPairs() {
    const built: Pair[] = missingBacks.map((card, i) => ({ card, back: pendingBacks[i] ?? null })).filter((p) => p.back);
    setPairs(built);
    setStep("pairing");
  }

  function removePair(index: number) {
    setPairs((prev) => prev.filter((_, i) => i !== index));
  }

  async function saveAll() {
    setStep("saving");
    setError(null);
    let saved = 0;
    for (let i = 0; i < pairs.length; i++) {
      setSavingIndex(i);
      const { card, back } = pairs[i];
      if (!back) continue;
      try {
        const fd = new FormData();
        fd.append("side", "back");
        fd.append("image", back.file);
        const res = await fetch(`/api/library/${card.id}/image`, { method: "PATCH", body: fd });
        if (res.ok) saved++;
      } catch {
        // Keep going — a single failed upload shouldn't abandon the rest of the batch.
      }
    }
    setSavedCount(saved);
    setStep("complete");
  }

  function startOver() {
    setPendingBacks([]);
    setPairs([]);
    setSavedCount(0);
    setError(null);
    setStep("select");
  }

  if (status === "loading" || step === "loading") return null;

  if (!session) {
    return (
      <div className="mx-auto max-w-sm px-4 sm:px-6 py-24 text-center">
        <h1 className="text-2xl font-bold tracking-tight">Sign in required</h1>
        <p className="text-muted text-sm mt-2">Only the collection owner can edit cards.</p>
        <Link
          href="/login"
          className="mt-6 inline-block px-4 py-2.5 rounded-md bg-brand text-white hover:opacity-90 transition-opacity"
        >
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-8">
      <Link href="/scan" className="text-muted hover:text-foreground text-sm">
        ← Add a Card
      </Link>
      <h1 className="text-3xl font-bold tracking-tight mt-4 mb-1">Add Back Photos</h1>
      <p className="text-muted text-sm mb-8">
        Bulk-add back photos to cards already in your collection that don&apos;t have one yet.
      </p>

      {error && <div className="mb-6 rounded-lg border border-down/40 bg-down/10 px-4 py-3 text-sm text-down">{error}</div>}

      {step === "select" && (
        <div className="space-y-6">
          {missingBacks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-surface p-12 text-center">
              <p className="text-muted text-sm">Every card in your collection already has a back photo.</p>
            </div>
          ) : (
            <>
              <p className="text-sm text-muted">
                {missingBacks.length} card{missingBacks.length === 1 ? "" : "s"} missing a back photo, most recently
                added first. Select back photos in that same order — you&apos;ll get a chance to double-check the
                pairing before anything saves.
              </p>

              <div
                onDrop={onDrop}
                onDragOver={(e) => e.preventDefault()}
                onClick={() => fileInputRef.current?.click()}
                className="cursor-pointer rounded-xl border-2 border-dashed border-border bg-surface hover:border-accent-2/50 transition-colors p-10 text-center"
              >
                {pendingBacks.length > 0 ? (
                  <div className="grid grid-cols-4 sm:grid-cols-6 gap-3">
                    {pendingBacks.map((b, i) => (
                      <div key={b.previewUrl} className="relative">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={b.previewUrl} alt="" className="w-full aspect-[3/4] rounded-md object-cover border border-border" />
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setPendingBacks((prev) => prev.filter((_, idx) => idx !== i));
                          }}
                          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-down text-white text-[10px] flex items-center justify-center"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                    <div className="flex items-center justify-center aspect-[3/4] rounded-md border border-dashed border-border text-muted text-xs">
                      + Add more
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="text-4xl mb-3">📷</p>
                    <p className="font-medium">Drop back photos here, or click to choose</p>
                    <p className="text-muted text-sm mt-1">Select as many as you have — extras beyond {missingBacks.length} are ignored</p>
                  </>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="sr-only"
                  onChange={(e) => {
                    if (e.target.files?.length) handleBacks(e.target.files);
                    e.target.value = "";
                  }}
                />
              </div>

              <button
                onClick={() => cameraInputRef.current?.click()}
                className="w-full py-3 rounded-md border border-border text-foreground hover:bg-surface-2 transition-colors text-sm font-medium"
              >
                📷 Take Photo
              </button>
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleBacks([file]);
                  e.target.value = "";
                }}
              />

              <button
                disabled={pendingBacks.length === 0}
                onClick={buildPairs}
                className="w-full py-3 rounded-md bg-brand text-white font-medium hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Continue with {Math.min(pendingBacks.length, missingBacks.length)} Pairing{Math.min(pendingBacks.length, missingBacks.length) === 1 ? "" : "s"}
              </button>
            </>
          )}
        </div>
      )}

      {step === "pairing" && (
        <div className="space-y-6">
          <p className="text-sm text-muted">
            Double-check each pairing below — remove one if it landed on the wrong card. Only paired rows get saved.
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            {pairs.map((pair, i) => (
              <div key={pair.card.id} className="rounded-xl border border-border bg-surface p-3 relative">
                <button
                  onClick={() => removePair(i)}
                  className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-down text-white text-xs flex items-center justify-center z-10"
                  title="Don't pair this one"
                >
                  ✕
                </button>
                <p className="text-xs text-muted mb-2 truncate">{pair.card.player}</p>
                <div className="flex gap-2">
                  {pair.card.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={pair.card.imageUrl} alt="Front" className="flex-1 min-w-0 aspect-[3/4] rounded-md object-cover border border-border" />
                  ) : (
                    <div className="flex-1 min-w-0 aspect-[3/4] rounded-md border border-border flex items-center justify-center text-2xl">🃏</div>
                  )}
                  {pair.back && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={pair.back.previewUrl} alt="Back" className="flex-1 min-w-0 aspect-[3/4] rounded-md object-cover border border-border" />
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => setStep("select")}
              className="px-4 py-3 rounded-md border border-border text-muted hover:text-foreground transition-colors"
            >
              Back
            </button>
            <button
              disabled={pairs.length === 0}
              onClick={saveAll}
              className="flex-1 py-3 rounded-md bg-brand text-white font-medium hover:opacity-90 transition-opacity disabled:opacity-40"
            >
              Save {pairs.length} Back Photo{pairs.length === 1 ? "" : "s"}
            </button>
          </div>
        </div>
      )}

      {step === "saving" && (
        <p className="text-center text-muted text-sm">
          Saving {savingIndex + 1} of {pairs.length}…
        </p>
      )}

      {step === "complete" && (
        <div className="space-y-6 text-center">
          <p className="text-4xl">🎉</p>
          <h2 className="text-xl font-bold">
            Added {savedCount} back photo{savedCount === 1 ? "" : "s"}
          </h2>
          <div className="flex gap-3 justify-center">
            <button
              onClick={startOver}
              className="px-4 py-3 rounded-md border border-border text-muted hover:text-foreground transition-colors"
            >
              Add More
            </button>
            <Link
              href="/"
              className="px-4 py-3 rounded-md bg-brand text-white font-medium hover:opacity-90 transition-opacity"
            >
              Back to Collection
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
