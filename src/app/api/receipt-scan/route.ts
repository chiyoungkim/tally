import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { scanReceipt, type ReceiptImageMediaType } from "@/lib/receipt-scan";

const ALLOWED_MEDIA_TYPES: ReceiptImageMediaType[] = ["image/jpeg", "image/png", "image/gif", "image/webp"];

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: "Receipt scanning isn't configured yet." }, { status: 503 });
  }

  const body = await request.json().catch(() => null);
  const imageBase64 = body?.imageBase64;
  const mediaType = body?.mediaType;
  if (typeof imageBase64 !== "string" || !ALLOWED_MEDIA_TYPES.includes(mediaType)) {
    return NextResponse.json({ error: "Invalid image" }, { status: 400 });
  }

  try {
    const result = await scanReceipt(imageBase64, mediaType);
    return NextResponse.json(result);
  } catch (error) {
    console.error("Receipt scan failed:", error);
    return NextResponse.json(
      { error: "Couldn't read that receipt. Try a clearer photo, or enter it manually." },
      { status: 502 },
    );
  }
}
