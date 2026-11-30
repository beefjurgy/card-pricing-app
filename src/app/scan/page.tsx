"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { CardIdentity, Sport } from "@/lib/types";
import { ALL_SPORTS as SPORTS } from "@/lib/cardFilters";
const PLATFORM_OPTIONS = ["Whatnot", "eBay", "Facebook", "Store"];

const EMPTY_IDENTITY: CardIdentity = {
  player: "",
  sport: "Baseball",
  year: "",
  brand: "",
  setName: "",
  cardNumber: "",
  parallel: "",
  otherDetails: "",
  gradingCompany: "",
  grade: "",
  certNumber: "",
  isAutograph: false,
  autographCompany: "",
  autographGrade: "",
};

type Step = "upload" | "backs" | "pairing" | "identifying" | "review" | "saving" | "complete";

interface QueueItem {
  front: File;
  frontPreviewUrl: string;
  back: File | null;
  backPreviewUrl: string | null;
}

// Phone camera photos routinely run 3-4MB uncompressed at full resolution —
// sending both front and back together easily blows past Vercel's 4.5MB
// serverless request body cap (the deployed app failed identification with
// exactly that symptom). A card's fine print is legible well below full
// camera resolution, so downscale + re-encode before any upload.
async function compressImage(file: File, maxDimension = 1600, quality = 0.85): Promise<File> {
  if (file.size < 1_000_000) return file; // already small — skip the round trip through canvas

  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
    const width = Math.round(bitmap.width * scale);
    const height = Math.round(bitmap.height * scale);

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!blob) return file;

    return new File([blob], file.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" });
  } catch {
    // Decoding/canvas can fail for an unusual format — fall back to the
    // original file rather than blocking the scan entirely.
    return file;
  }
}

export default function ScanPage() {
  const router = useRouter();
  const { data: session, status } = useSession();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const backFileInputRef = useRef<HTMLInputElement>(null);
  const backCameraInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<Step>("upload");

  // Staged before pairing/identification begins — front and back photos are
  // picked independently (possibly across several drops/taps), then paired
  // up by selection order once "Start" is clicked. Kept separate from the
  // queue itself so removing a stray photo here is a plain array filter.
  const [pendingFronts, setPendingFronts] = useState<{ file: File; previewUrl: string }[]>([]);
  const [pendingBacks, setPendingBacks] = useState<{ file: File; previewUrl: string }[]>([]);

  // The queue, built once from pendingFronts/pendingBacks — one entry per
  // card, walked front-to-back as each is identified, reviewed, and saved.
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [savedCards, setSavedCards] = useState<{ id: string; player: string }[]>([]);
  const current = queue[currentIndex] ?? null;
  const isBatch = queue.length > 1;

  const [identity, setIdentity] = useState<CardIdentity>(EMPTY_IDENTITY);
  const [identifyConfidence, setIdentifyConfidence] = useState<"high" | "medium" | "low">("medium");
  const [identifyNotes, setIdentifyNotes] = useState("");
  const [needsApiKey, setNeedsApiKey] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [purchasePrice, setPurchasePrice] = useState("");
  const [purchaseDate, setPurchaseDate] = useState("");
  const [purchasePlatform, setPurchasePlatform] = useState("");

  async function handleFronts(files: FileList | File[]) {
    setError(null);
    const compressed = await Promise.all(Array.from(files).map((file) => compressImage(file)));
    setPendingFronts((prev) => [...prev, ...compressed.map((file) => ({ file, previewUrl: URL.createObjectURL(file) }))]);
  }

  async function handleBacks(files: FileList | File[]) {
    const compressed = await Promise.all(Array.from(files).map((file) => compressImage(file)));
    setPendingBacks((prev) => [...prev, ...compressed.map((file) => ({ file, previewUrl: URL.createObjectURL(file) }))]);
  }

  function onDrop(e: React.DragEvent) {
    e.preventDefault();
    if (e.dataTransfer.files?.length) handleFronts(e.dataTransfer.files);
  }

  function resetIdentityState() {
    setIdentity(EMPTY_IDENTITY);
    setIdentifyConfidence("medium");
    setIdentifyNotes("");
    setNeedsApiKey(false);
    setPurchasePrice("");
    setPurchaseDate("");
    setPurchasePlatform("");
    setError(null);
  }

  async function identifyAt(items: QueueItem[], index: number) {
    const item = items[index];
    if (!item) return;
    setStep("identifying");
    setError(null);
    try {
      const fd = new FormData();
      fd.append("image", item.front);
      if (item.back) fd.append("backImage", item.back);
      const res = await fetch("/api/identify", { method: "POST", body: fd });
      const data = await res.json();

      if (data.needsApiKey) {
        setNeedsApiKey(true);
        setIdentity(EMPTY_IDENTITY);
        setStep("review");
        return;
      }
      if (data.error) {
        // A manual-entry fallback rather than kicking back to "upload" —
        // that step no longer represents "this one photo," so staying in
        // review with blank fields (or Skip) keeps a batch moving.
        setError(data.error);
        setIdentity(EMPTY_IDENTITY);
        setStep("review");
        return;
      }

      const result = data.identity;
      setIdentity({
        player: result.player || "",
        sport: (SPORTS.includes(result.sport) ? result.sport : "Baseball") as Sport,
        year: result.year || "",
        brand: result.brand || "",
        setName: result.setName || "",
        cardNumber: result.cardNumber || "",
        parallel: result.parallel || "",
        otherDetails: "",
        gradingCompany: result.gradingCompany || "",
        grade: result.grade || "",
        certNumber: result.certNumber || "",
        isAutograph: Boolean(result.isAutograph),
        autographCompany: result.autographCompany || "",
        autographGrade: result.autographGrade || "",
      });
      setIdentifyConfidence(result.confidence || "medium");
      setIdentifyNotes(result.notes || "");
      setStep("review");
    } catch {
      setError("Could not reach the identification service. Try again.");
      setIdentity(EMPTY_IDENTITY);
      setStep("review");
    }
  }

  function startQueue() {
    if (pendingFronts.length === 0) return;
    const items: QueueItem[] = pendingFronts.map(({ file, previewUrl }, i) => ({
      front: file,
      frontPreviewUrl: previewUrl,
      back: pendingBacks[i]?.file ?? null,
      backPreviewUrl: pendingBacks[i]?.previewUrl ?? null,
    }));
    setQueue(items);
    setCurrentIndex(0);
    setSavedCards([]);
    if (items.length > 1) {
      setStep("pairing");
    } else {
      resetIdentityState();
      identifyAt(items, 0);
    }
  }

  function removeQueueItem(index: number) {
    setQueue((prev) => prev.filter((_, i) => i !== index));
  }

  function removeQueueItemBack(index: number) {
    setQueue((prev) => prev.map((item, i) => (i === index ? { ...item, back: null, backPreviewUrl: null } : item)));
  }

  function advanceOrFinish() {
    const next = currentIndex + 1;
    if (next < queue.length) {
      setCurrentIndex(next);
      resetIdentityState();
      identifyAt(queue, next);
    } else {
      setStep("complete");
    }
  }

  async function addToLibrary() {
    if (!identity.player.trim()) {
      setError("Player name is required.");
      return;
    }
    setStep("saving");
    setError(null);
    try {
      const fd = new FormData();
      if (current?.front) fd.append("image", current.front);
      if (current?.back) fd.append("backImage", current.back);
      fd.append("identity", JSON.stringify(identity));
      fd.append("identifyConfidence", identifyConfidence);
      fd.append("identifyNotes", identifyNotes);
      if (purchasePrice.trim()) fd.append("purchasePrice", purchasePrice.trim());
      if (purchaseDate) fd.append("purchaseDate", purchaseDate);
      if (purchasePlatform.trim()) fd.append("purchasePlatform", purchasePlatform.trim());
      const res = await fetch("/api/library", { method: "POST", body: fd });
      const data = await res.json();
      if (data.error) {
        setError(data.error);
        setStep("review");
        return;
      }
      if (isBatch) {
        setSavedCards((prev) => [...prev, { id: data.card.id, player: data.card.player }]);
        advanceOrFinish();
      } else {
        router.push(`/card/${data.card.id}`);
      }
    } catch {
      setError("Could not save this card. Try again.");
      setStep("review");
    }
  }

  function skipCurrent() {
    advanceOrFinish();
  }

  function startOver() {
    setStep("upload");
    setPendingFronts([]);
    setPendingBacks([]);
    setQueue([]);
    setCurrentIndex(0);
    setSavedCards([]);
    resetIdentityState();
  }

  function field<K extends keyof CardIdentity>(key: K) {
    return {
      value: identity[key],
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
        setIdentity((prev) => ({ ...prev, [key]: e.target.value })),
    };
  }

  if (status === "loading") return null;

  if (!session) {
    return (
      <div className="mx-auto max-w-sm px-4 sm:px-6 py-24 text-center">
        <h1 className="text-2xl font-bold tracking-tight">Sign in required</h1>
        <p className="text-muted text-sm mt-2">Only the collection owner can add cards.</p>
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
      <h1 className="text-3xl font-bold tracking-tight mb-1">Add a Card</h1>
      <p className="text-muted text-sm mb-8">
        Upload one or many photos at once and we&apos;ll identify each card, then look up recent sales to estimate its
        value.
      </p>

      {error && (
        <div className="mb-6 rounded-lg border border-down/40 bg-down/10 px-4 py-3 text-sm text-down">{error}</div>
      )}

      {step === "upload" && (
        <div className="space-y-6">
          <div
            onDrop={onDrop}
            onDragOver={(e) => e.preventDefault()}
            onClick={() => fileInputRef.current?.click()}
            className="cursor-pointer rounded-xl border-2 border-dashed border-border bg-surface hover:border-accent-2/50 transition-colors p-10 text-center"
          >
            {pendingFronts.length > 0 ? (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                {pendingFronts.map((f, i) => (
                  <div key={f.previewUrl} className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={f.previewUrl} alt="" className="w-full aspect-[3/4] rounded-md object-cover border border-border" />
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setPendingFronts((prev) => prev.filter((_, idx) => idx !== i));
                      }}
                      className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-down text-white text-xs flex items-center justify-center"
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
                <p className="font-medium">Drop one or more card photos here, or click to choose</p>
                <p className="text-muted text-sm mt-1">JPG or PNG, front of each card works best</p>
              </>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              onChange={(e) => {
                if (e.target.files?.length) handleFronts(e.target.files);
                e.target.value = "";
              }}
            />
          </div>

          <div className="flex gap-3">
            <button
              onClick={() => cameraInputRef.current?.click()}
              className="flex-1 py-3 rounded-md border border-border text-foreground hover:bg-surface-2 transition-colors text-sm font-medium"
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
                if (file) handleFronts([file]);
                e.target.value = "";
              }}
            />
          </div>

          <button
            disabled={pendingFronts.length === 0}
            onClick={() => setStep("backs")}
            className="w-full py-3 rounded-md bg-brand text-white font-medium hover:opacity-90 transition-opacity disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {pendingFronts.length > 1 ? `Continue with ${pendingFronts.length} Cards` : "Continue"}
          </button>
        </div>
      )}

      {step === "backs" && (
        <div className="space-y-6">
          <div className="rounded-xl border border-border bg-surface p-4">
            <p className="text-sm font-medium">
              Back photos <span className="text-muted font-normal">(optional)</span>
            </p>
            <p className="text-muted text-xs mt-0.5 mb-3">
              Helps confirm the set, card number, or a serial number the front doesn&apos;t show clearly. Select backs
              in the same order as the fronts you just picked — you&apos;ll get a chance to double-check the pairing
              before anything&apos;s identified.
            </p>
            {pendingBacks.length > 0 && (
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 mb-3">
                {pendingBacks.map((b, i) => (
                  <div key={b.previewUrl} className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={b.previewUrl} alt="" className="w-full aspect-[3/4] rounded-md object-cover border border-border" />
                    <button
                      onClick={() => setPendingBacks((prev) => prev.filter((_, idx) => idx !== i))}
                      className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-down text-white text-[10px] flex items-center justify-center"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="flex gap-3">
              <button
                onClick={() => backFileInputRef.current?.click()}
                className="flex-1 py-2 rounded-md border border-border text-sm hover:bg-surface-2 transition-colors"
              >
                Choose Photos
              </button>
              <button
                onClick={() => backCameraInputRef.current?.click()}
                className="flex-1 py-2 rounded-md border border-border text-sm hover:bg-surface-2 transition-colors"
              >
                📷 Take Photo
              </button>
            </div>
            <input
              ref={backFileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              onChange={(e) => {
                if (e.target.files?.length) handleBacks(e.target.files);
                e.target.value = "";
              }}
            />
            <input
              ref={backCameraInputRef}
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
          </div>

          <div className="flex gap-3">
            <button
              onClick={() => setStep("upload")}
              className="px-4 py-3 rounded-md border border-border text-muted hover:text-foreground transition-colors"
            >
              Back
            </button>
            <button
              onClick={startQueue}
              className="flex-1 py-3 rounded-md bg-brand text-white font-medium hover:opacity-90 transition-opacity"
            >
              {pendingBacks.length > 0 ? `Continue with ${pendingBacks.length} Back Photo${pendingBacks.length === 1 ? "" : "s"}` : "Skip — No Back Photos"}
            </button>
          </div>
        </div>
      )}

      {step === "pairing" && (
        <div className="space-y-6">
          <p className="text-sm text-muted">
            Double-check the front/back pairing below before we identify all {queue.length} cards — remove a back
            photo if it landed on the wrong card, or remove a card entirely if it doesn&apos;t belong.
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
            {queue.map((item, i) => (
              <div key={item.frontPreviewUrl} className="rounded-xl border border-border bg-surface p-3 relative">
                <button
                  onClick={() => removeQueueItem(i)}
                  className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-down text-white text-xs flex items-center justify-center z-10"
                  title="Remove this card"
                >
                  ✕
                </button>
                <p className="text-xs text-muted mb-2">Card {i + 1}</p>
                <div className="flex gap-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={item.frontPreviewUrl} alt="Front" className="flex-1 aspect-[3/4] rounded-md object-cover border border-border" />
                  {item.backPreviewUrl && (
                    <div className="flex-1 relative">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={item.backPreviewUrl} alt="Back" className="w-full aspect-[3/4] rounded-md object-cover border border-border" />
                      <button
                        onClick={() => removeQueueItemBack(i)}
                        className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-down text-white text-[10px] flex items-center justify-center"
                        title="Remove back photo from this card"
                      >
                        ✕
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="flex gap-3">
            <button
              onClick={startOver}
              className="px-4 py-3 rounded-md border border-border text-muted hover:text-foreground transition-colors"
            >
              Back
            </button>
            <button
              disabled={queue.length === 0}
              onClick={() => {
                resetIdentityState();
                identifyAt(queue, 0);
              }}
              className="flex-1 py-3 rounded-md bg-brand text-white font-medium hover:opacity-90 transition-opacity disabled:opacity-40"
            >
              Start Identifying ({queue.length} card{queue.length === 1 ? "" : "s"})
            </button>
          </div>
        </div>
      )}

      {(step === "identifying" || step === "review" || step === "saving") && (
        <div className="space-y-6">
          {isBatch && (
            <p className="text-sm text-muted">
              Card {currentIndex + 1} of {queue.length}
              {savedCards.length > 0 && ` · ${savedCards.length} saved so far`}
            </p>
          )}

          {current && (
            <div className="flex items-center justify-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={current.frontPreviewUrl} alt="Front of card" className="max-h-56 rounded-lg object-contain" />
              {current.backPreviewUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={current.backPreviewUrl} alt="Back of card" className="max-h-56 rounded-lg object-contain" />
              )}
            </div>
          )}

          {step === "identifying" && <p className="text-center text-muted text-sm">Identifying card…</p>}

          {step !== "identifying" && (
            <>
              {needsApiKey && (
                <div className="rounded-lg border border-accent/40 bg-accent/10 px-4 py-3 text-sm text-accent">
                  AI identification isn&apos;t configured yet (no <code>ANTHROPIC_API_KEY</code> set on the server). Fill
                  in the card details below by hand — everything else still works.
                </div>
              )}
              {!needsApiKey && identifyNotes && (
                <div className="rounded-lg border border-border bg-surface px-4 py-3 text-sm text-muted">
                  <span className="text-foreground font-medium">AI notes: </span>
                  {identifyNotes}
                </div>
              )}

              <div className="rounded-xl border border-border bg-surface p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="flex flex-col gap-1 text-sm sm:col-span-2">
                  Player *
                  <input
                    {...field("player")}
                    required
                    placeholder="e.g. Mike Trout"
                    className="px-3 py-2 rounded-md bg-surface-2 border border-border focus:border-accent-2 outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Sport
                  <select
                    {...field("sport")}
                    className="px-3 py-2 rounded-md bg-surface-2 border border-border focus:border-accent-2 outline-none"
                  >
                    {SPORTS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Year
                  <input
                    {...field("year")}
                    placeholder="e.g. 2011"
                    className="px-3 py-2 rounded-md bg-surface-2 border border-border focus:border-accent-2 outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Brand
                  <input
                    {...field("brand")}
                    placeholder="e.g. Topps"
                    className="px-3 py-2 rounded-md bg-surface-2 border border-border focus:border-accent-2 outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Set
                  <input
                    {...field("setName")}
                    placeholder="e.g. Chrome"
                    className="px-3 py-2 rounded-md bg-surface-2 border border-border focus:border-accent-2 outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Card Number
                  <input
                    {...field("cardNumber")}
                    placeholder="e.g. 193"
                    className="px-3 py-2 rounded-md bg-surface-2 border border-border focus:border-accent-2 outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Parallel / Variant
                  <input
                    {...field("parallel")}
                    placeholder="e.g. Base Rookie, Silver Prizm"
                    className="px-3 py-2 rounded-md bg-surface-2 border border-border focus:border-accent-2 outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Other
                  <input
                    {...field("otherDetails")}
                    placeholder="e.g. Color Match"
                    className="px-3 py-2 rounded-md bg-surface-2 border border-border focus:border-accent-2 outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Grading Company
                  <input
                    {...field("gradingCompany")}
                    placeholder="e.g. PSA (leave blank if raw)"
                    className="px-3 py-2 rounded-md bg-surface-2 border border-border focus:border-accent-2 outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Grade
                  <input
                    {...field("grade")}
                    placeholder="e.g. 10"
                    className="px-3 py-2 rounded-md bg-surface-2 border border-border focus:border-accent-2 outline-none"
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  Cert # (from the slab label)
                  <input
                    {...field("certNumber")}
                    placeholder="e.g. 55120539 (leave blank if raw)"
                    className="px-3 py-2 rounded-md bg-surface-2 border border-border focus:border-accent-2 outline-none"
                  />
                </label>
              </div>

              <div className="rounded-xl border border-border bg-surface p-5 space-y-4">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={identity.isAutograph}
                    onChange={(e) =>
                      setIdentity((prev) => ({
                        ...prev,
                        isAutograph: e.target.checked,
                        ...(e.target.checked ? {} : { autographCompany: "", autographGrade: "" }),
                      }))
                    }
                    className="accent-accent"
                  />
                  ✍️ Autographed
                </label>
                {identity.isAutograph && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <label className="flex flex-col gap-1 text-sm">
                      Autograph Authenticator
                      <input
                        {...field("autographCompany")}
                        placeholder="e.g. PSA/DNA, JSA, Beckett Authentication"
                        className="px-3 py-2 rounded-md bg-surface-2 border border-border focus:border-accent-2 outline-none"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-sm">
                      Autograph Grade
                      <input
                        {...field("autographGrade")}
                        placeholder="e.g. 10 (leave blank if not separately graded)"
                        className="px-3 py-2 rounded-md bg-surface-2 border border-border focus:border-accent-2 outline-none"
                      />
                    </label>
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-border bg-surface p-5 space-y-4">
                <p className="text-sm font-medium">💰 Purchase Info (optional)</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <label className="flex flex-col gap-1 text-sm">
                    Price Paid
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={purchasePrice}
                      onChange={(e) => setPurchasePrice(e.target.value)}
                      placeholder="e.g. 45.00"
                      className="px-3 py-2 rounded-md bg-surface-2 border border-border focus:border-accent-2 outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-sm">
                    Date Purchased
                    <input
                      type="date"
                      value={purchaseDate}
                      onChange={(e) => setPurchaseDate(e.target.value)}
                      className="px-3 py-2 rounded-md bg-surface-2 border border-border focus:border-accent-2 outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-sm">
                    Platform / Source
                    <select
                      value={purchasePlatform}
                      onChange={(e) => setPurchasePlatform(e.target.value)}
                      className="px-3 py-2 rounded-md bg-surface-2 border border-border focus:border-accent-2 outline-none"
                    >
                      <option value="">—</option>
                      {PLATFORM_OPTIONS.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>

              <div className="flex gap-3">
                {isBatch && (
                  <button
                    onClick={skipCurrent}
                    disabled={step === "saving"}
                    className="px-4 py-3 rounded-md border border-border text-muted hover:text-foreground transition-colors disabled:opacity-40"
                  >
                    Skip
                  </button>
                )}
                <button
                  disabled={step === "saving"}
                  onClick={addToLibrary}
                  className="flex-1 py-3 rounded-md bg-brand text-white font-medium hover:opacity-90 transition-opacity disabled:opacity-40"
                >
                  {step === "saving"
                    ? "Saving…"
                    : isBatch && currentIndex < queue.length - 1
                      ? "Save & Next Card"
                      : "Get Valuation & Add to Nukes"}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {step === "complete" && (
        <div className="space-y-6 text-center">
          <p className="text-4xl">🎉</p>
          <h2 className="text-xl font-bold">
            Added {savedCards.length} card{savedCards.length === 1 ? "" : "s"}
          </h2>
          <div className="flex flex-col gap-2 max-w-sm mx-auto text-left">
            {savedCards.map((c) => (
              <Link key={c.id} href={`/card/${c.id}`} className="text-sm text-accent hover:underline">
                {c.player} ↗
              </Link>
            ))}
          </div>
          <div className="flex gap-3 justify-center">
            <button
              onClick={startOver}
              className="px-4 py-3 rounded-md border border-border text-muted hover:text-foreground transition-colors"
            >
              Scan More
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
