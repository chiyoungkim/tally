import { NextRequest, NextResponse } from "next/server";
import { put } from "@vercel/blob";
import { requireUser } from "@/lib/session";

export async function POST(request: NextRequest) {
  await requireUser();

  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json({ error: "Blob storage not configured" }, { status: 501 });
  }

  const filename = request.nextUrl.searchParams.get("filename");
  if (!filename || !request.body) {
    return NextResponse.json({ error: "Missing file" }, { status: 400 });
  }

  const blob = await put(`receipts/${Date.now()}-${filename}`, request.body, {
    access: "public",
    addRandomSuffix: true,
  });

  return NextResponse.json({ url: blob.url });
}
