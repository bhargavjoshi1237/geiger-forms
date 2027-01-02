import { withBody } from "@/lib/agent/http";
import { runCall } from "@/lib/agent/run";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Runs one of the assistant's tool calls as the signed-in person.
export function POST(request) {
  return withBody(request, runCall);
}
