import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getBuyerThreads, getSellerThreads } from "@/lib/inquiries";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  const [asSeller, asBuyer] = await Promise.all([getSellerThreads(session.user.id), getBuyerThreads(session.user.id)]);
  return NextResponse.json({ asSeller, asBuyer });
}
