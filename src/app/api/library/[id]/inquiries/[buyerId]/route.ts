import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getCard } from "@/lib/library";
import { addInquiryMessage, getThreadMessages } from "@/lib/inquiries";

const MAX_MESSAGE_LENGTH = 2000;

// A thread is private to exactly two people: the buyer named in the URL,
// and whoever currently owns the card. Every other signed-in user — even
// one who's seen the card — gets a 403, the same boundary comments and
// reactions never needed because those are public by design.
async function authorizeThreadAccess(cardId: string, buyerId: string) {
  const session = await auth();
  if (!session?.user?.id) return { error: NextResponse.json({ error: "Sign in required." }, { status: 401 }) };

  const card = await getCard(cardId);
  if (!card) return { error: NextResponse.json({ error: "Not found" }, { status: 404 }) };

  const viewerId = session.user.id;
  const isBuyer = viewerId === buyerId;
  const isSeller = viewerId === card.userId;
  if (!isBuyer && !isSeller) {
    return { error: NextResponse.json({ error: "You don't have access to this conversation." }, { status: 403 }) };
  }
  return { viewerId, card };
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string; buyerId: string }> }) {
  const { id, buyerId } = await params;
  const authz = await authorizeThreadAccess(id, buyerId);
  if ("error" in authz) return authz.error;

  const messages = await getThreadMessages(id, buyerId);
  return NextResponse.json({ messages });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; buyerId: string }> }) {
  const { id, buyerId } = await params;
  const authz = await authorizeThreadAccess(id, buyerId);
  if ("error" in authz) return authz.error;

  const { body } = (await req.json()) as { body?: string };
  const trimmed = body?.trim();
  if (!trimmed) return NextResponse.json({ error: "Message can't be empty." }, { status: 400 });
  if (trimmed.length > MAX_MESSAGE_LENGTH) {
    return NextResponse.json({ error: `Message must be under ${MAX_MESSAGE_LENGTH} characters.` }, { status: 400 });
  }

  const message = await addInquiryMessage(id, buyerId, authz.viewerId, trimmed);
  return NextResponse.json({ message });
}
