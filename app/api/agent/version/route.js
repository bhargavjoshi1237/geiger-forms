import { withBody } from "@/lib/agent/http";
import { versionOf } from "@/lib/agent/run";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Keeps the form as it was at some point in a chat as a version.
export function POST(request) {
  return withBody(request, versionOf);
}
