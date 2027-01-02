import { withPerson } from "@/lib/agent/http";
import { agentStatus } from "@/lib/agent/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Whether the signed-in person can use AI in a project, and how many credits are left.
export function GET(request) {
  return withPerson((ctx) => agentStatus(ctx, new URL(request.url).searchParams.get("projectId")));
}
