import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getCard, getRelatedCards } from "@/lib/library";
import { redactForViewer } from "@/lib/ownership";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth();
  const card = await getCard(id);
  if (!card) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const viewerId = session?.user?.id;
  const { bySet, byPlayer } = await getRelatedCards(card, viewerId);
  return NextResponse.json({
    bySet: bySet.map((c) => redactForViewer(c, viewerId)),
    byPlayer: byPlayer.map((c) => redactForViewer(c, viewerId)),
  });
}
