import { listChats, manageChat } from "@/lib/agent/chats";
import { withBody, withPerson } from "@/lib/agent/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// The person's chats about one form: GET lists them, and POST renames, pins, copies, rates or deletes one.
export function GET(request) {
  return withPerson((ctx) => listChats(ctx, new URL(request.url).searchParams.get("formId")));
}

export function POST(request) {
  return withBody(request, manageChat);
}
