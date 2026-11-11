import "server-only";
import { neon } from "@neondatabase/serverless";

const sql = neon(process.env.DATABASE_URL!);

export interface InquiryMessage {
  id: string;
  senderId: string;
  senderUsername: string | null;
  body: string;
  createdAt: string;
}

interface MessageRow {
  id: string;
  sender_id: string;
  sender_username: string | null;
  body: string;
  created_at: string;
}

function rowToMessage(row: MessageRow): InquiryMessage {
  return {
    id: row.id,
    senderId: row.sender_id,
    senderUsername: row.sender_username,
    body: row.body,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

// A thread is identified by (cardId, buyerId) — the seller is always
// whoever currently owns the card, derived via a join rather than stored
// per-message, same reasoning comments.ts derives a card's owner instead of
// duplicating it. Multiple buyers can each have their own private thread
// about the same card; nothing here assumes only one.
export async function getThreadMessages(cardId: string, buyerId: string): Promise<InquiryMessage[]> {
  const rows = (await sql`
    SELECT m.id, m.sender_id, u.username AS sender_username, m.body, m.created_at
    FROM card_inquiries m
    JOIN users u ON u.id = m.sender_id
    WHERE m.card_id = ${cardId} AND m.buyer_id = ${buyerId}
    ORDER BY m.created_at ASC
  `) as MessageRow[];
  return rows.map(rowToMessage);
}

export async function addInquiryMessage(cardId: string, buyerId: string, senderId: string, body: string): Promise<InquiryMessage> {
  const id = crypto.randomUUID();
  await sql`
    INSERT INTO card_inquiries (id, card_id, buyer_id, sender_id, body)
    VALUES (${id}, ${cardId}, ${buyerId}, ${senderId}, ${body})
  `;
  const rows = (await sql`
    SELECT m.id, m.sender_id, u.username AS sender_username, m.body, m.created_at
    FROM card_inquiries m
    JOIN users u ON u.id = m.sender_id
    WHERE m.id = ${id}
  `) as MessageRow[];
  return rowToMessage(rows[0]);
}

export interface InquiryThreadSummary {
  cardId: string;
  cardPlayer: string;
  cardImageUrl: string;
  askingPrice: number | null;
  buyerId: string;
  buyerUsername: string | null;
  counterpartUsername: string | null; // the other party in the thread — the seller when viewed as buyer, the buyer when viewed as seller
  lastMessage: string;
  lastMessageAt: string;
}

interface ThreadSummaryRow {
  card_id: string;
  card_player: string;
  card_image_url: string;
  asking_price: string | null;
  buyer_id: string;
  buyer_username: string | null;
  counterpart_username: string | null;
  last_message: string;
  last_message_at: string;
}

function rowToThreadSummary(row: ThreadSummaryRow): InquiryThreadSummary {
  return {
    cardId: row.card_id,
    cardPlayer: row.card_player,
    cardImageUrl: row.card_image_url,
    askingPrice: row.asking_price !== null ? Number(row.asking_price) : null,
    buyerId: row.buyer_id,
    buyerUsername: row.buyer_username,
    counterpartUsername: row.counterpart_username,
    lastMessage: row.last_message,
    lastMessageAt: new Date(row.last_message_at).toISOString(),
  };
}

// Threads on cards this user owns — one row per distinct buyer who's
// messaged about any of their for-sale cards, most recently active first.
export async function getSellerThreads(sellerId: string): Promise<InquiryThreadSummary[]> {
  const rows = (await sql`
    SELECT DISTINCT ON (m.card_id, m.buyer_id)
      m.card_id, c.player AS card_player, c.image_url AS card_image_url, c.asking_price,
      m.buyer_id, bu.username AS buyer_username, bu.username AS counterpart_username,
      m.body AS last_message, m.created_at AS last_message_at
    FROM card_inquiries m
    JOIN cards c ON c.id = m.card_id
    JOIN users bu ON bu.id = m.buyer_id
    WHERE c.user_id = ${sellerId}
    ORDER BY m.card_id, m.buyer_id, m.created_at DESC
  `) as ThreadSummaryRow[];
  return rows.map(rowToThreadSummary).sort((a, b) => (a.lastMessageAt < b.lastMessageAt ? 1 : -1));
}

// Threads this user started as a buyer, across any seller's cards.
export async function getBuyerThreads(buyerId: string): Promise<InquiryThreadSummary[]> {
  const rows = (await sql`
    SELECT DISTINCT ON (m.card_id, m.buyer_id)
      m.card_id, c.player AS card_player, c.image_url AS card_image_url, c.asking_price,
      m.buyer_id, bu.username AS buyer_username, su.username AS counterpart_username,
      m.body AS last_message, m.created_at AS last_message_at
    FROM card_inquiries m
    JOIN cards c ON c.id = m.card_id
    JOIN users su ON su.id = c.user_id
    JOIN users bu ON bu.id = m.buyer_id
    WHERE m.buyer_id = ${buyerId}
    ORDER BY m.card_id, m.buyer_id, m.created_at DESC
  `) as ThreadSummaryRow[];
  return rows.map(rowToThreadSummary).sort((a, b) => (a.lastMessageAt < b.lastMessageAt ? 1 : -1));
}
