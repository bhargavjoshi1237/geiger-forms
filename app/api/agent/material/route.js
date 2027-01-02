import { withBody } from "@/lib/agent/http";
import { materialUpload } from "@/lib/agent/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// A one-time address to upload one file for the assistant to.
export function POST(request) {
  return withBody(request, materialUpload);
}
