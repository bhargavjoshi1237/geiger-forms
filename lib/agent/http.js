import "server-only";
import { apiFailure } from "@/lib/server/forms-api";
import { json, readJson } from "@/lib/server/http";
import { signedIn } from "./access";

// Runs one of the assistant's routes as the signed-in person and turns what it throws into an answer the page can show.

const NO_STORE = { "Cache-Control": "no-store" };
const MAX_BODY = 512 * 1024;

export async function withPerson(work) {
  try {
    return json(await work(await signedIn()), 200, NO_STORE);
  } catch (error) {
    return apiFailure(error, "agent");
  }
}

// `work` gets the signed-in person and the request's JSON body.
export async function withBody(request, work) {
  const { body, error } = await readJson(request, MAX_BODY);
  return error ?? withPerson((ctx) => work(ctx, body));
}
