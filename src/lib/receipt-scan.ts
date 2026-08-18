import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();

export type ScannedReceipt = {
  merchant: string | null;
  date: string | null;
  currency: string | null;
  items: { description: string; amount: string }[];
  tax: string | null;
  tip: string | null;
  total: string;
};

const RECEIPT_TOOL: Anthropic.Tool = {
  name: "extract_receipt",
  description: "Extract structured line-item data from a photo of a receipt.",
  input_schema: {
    type: "object",
    properties: {
      merchant: { type: "string", description: "Store or restaurant name, if visible" },
      date: { type: "string", description: "Purchase date in YYYY-MM-DD format, if visible" },
      currency: { type: "string", description: "3-letter currency code, e.g. USD. Default to USD if not shown." },
      items: {
        type: "array",
        description: "Line items on the receipt",
        items: {
          type: "object",
          properties: {
            description: { type: "string" },
            amount: { type: "string", description: "Price as a plain decimal string, e.g. 12.99" },
          },
          required: ["description", "amount"],
        },
      },
      tax: { type: "string", description: "Tax amount as a decimal string, if shown" },
      tip: { type: "string", description: "Tip amount as a decimal string, if shown" },
      total: { type: "string", description: "Grand total as a decimal string" },
    },
    required: ["items", "total"],
  },
};

export type ReceiptImageMediaType = "image/jpeg" | "image/png" | "image/gif" | "image/webp";

export async function scanReceipt(base64Data: string, mediaType: ReceiptImageMediaType): Promise<ScannedReceipt> {
  const message = await client.messages.create({
    model: "claude-haiku-4-5",
    max_tokens: 1024,
    tools: [RECEIPT_TOOL],
    tool_choice: { type: "tool", name: "extract_receipt" },
    messages: [
      {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: mediaType, data: base64Data } },
          { type: "text", text: "Extract this receipt's line items and totals." },
        ],
      },
    ],
  });

  const toolUse = message.content.find((block) => block.type === "tool_use");
  if (!toolUse || toolUse.type !== "tool_use") {
    throw new Error("Receipt scan did not return structured data");
  }

  return toolUse.input as ScannedReceipt;
}
