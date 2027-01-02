import { withBody } from "@/lib/agent/http";
import { undoCalls } from "@/lib/agent/run";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Takes back changes one chat made.
export function POST(request) {
  return withBody(request, undoCalls);
}
