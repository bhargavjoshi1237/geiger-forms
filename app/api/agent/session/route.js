import { withBody } from "@/lib/agent/http";
import { openSession } from "@/lib/agent/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Opens a chat about one form and gives the page what it needs to talk to the AI gateway.
export function POST(request) {
  return withBody(request, openSession);
}
