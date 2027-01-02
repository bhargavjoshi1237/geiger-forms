"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { builderApi } from "@/lib/ai_builder/api";
import { createChats } from "@/lib/ai_builder/chats";
import { clearStart, readStart, returnToDraft } from "@/lib/ai_builder/handoff";
import { OPENING } from "@/lib/ai_builder/runner";
import { smaller } from "@/lib/ai_builder/picture";
import { MEDIA_MAX_MB, uploadFormImage } from "@/lib/supabase/storage";

// A picture over the limit for forms goes up smaller instead of not at all.
const storePicture = async (formId, file) => uploadFormImage(formId, file.size > MEDIA_MAX_MB * 1024 * 1024 ? await smaller(file) : file);

const nothing = () => () => {};
const opening = () => OPENING;

const EFFORT = "forms.ai-builder.thinking";

// The thinking level picked last on this device, for the next new chat. Storage can be blocked.
function usualEffort() {
  try {
    return localStorage.getItem(EFFORT);
  } catch {
    return null;
  }
}

function keepEffort(level) {
  try {
    localStorage.setItem(EFFORT, level);
  } catch {
    // The chat itself still has it.
  }
}

// The chats of one form for as long as the builder is open. The hooks can change between renders, so the chats are handed the latest ones.
// `hold` keeps the editor from saving while the server changes the form, and gives back what lets it go on.
export function useBuilder(formId, hooks, hold) {
  const [chats] = useState(() => {
    const held = (call) => async (body) => {
      const release = await hold();
      try {
        return await call(body);
      } finally {
        release();
      }
    };
    return createChats({ api: { ...builderApi, tool: held(builderApi.tool), undo: held(builderApi.undo) }, formId });
  });

  useEffect(() => chats.use({ ...hooks, storePicture: (file) => storePicture(formId, file), usualEffort, onEffort: keepEffort, onUnsent: (items) => returnToDraft(formId, items) }));

  useEffect(() => {
    chats.begin({ resume: !readStart(formId) });
    return () => returnToDraft(formId, chats.close());
  }, [formId, chats]);

  const list = useSyncExternalStore(chats.subscribe, chats.getState, chats.getState);
  const { runner } = list;
  const state = useSyncExternalStore(runner?.subscribe ?? nothing, runner?.getState ?? opening, runner?.getState ?? opening);
  // Whatever was written in the New form dialog goes as soon as a chat is open, also when opening took a second try.
  useEffect(() => {
    const start = state.phase === "ready" ? readStart(formId) : null;
    if (start && runner?.send(start)) clearStart(formId);
  }, [formId, runner, state.phase]);

  return { chats, list, runner, state };
}
