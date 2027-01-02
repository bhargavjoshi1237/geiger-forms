// What the builder should find when it opens again. In memory only, so attached files survive the trip.

// The first message, written in the New form dialog.
const starts = new Map();
export const leaveStart = (formId, message) => starts.set(formId, message);
export const readStart = (formId) => starts.get(formId) || null;
export const clearStart = (formId) => starts.delete(formId);

// What is in the message box, so closing the builder or opening another screen doesn't lose it.
const drafts = new Map();
export function keepDraft(formId, draft) {
  drafts.set(formId, draft);
}
export const readDraft = (formId) => ({ text: "", files: [], picks: [], quote: "", ...drafts.get(formId) });

// Messages that never went out go back into the box, in the order they were written.
export function returnToDraft(formId, items) {
  if (!items.length) return;
  const all = [...items, readDraft(formId)];
  keepDraft(formId, { text: all.map((item) => item.text).filter(Boolean).join("\n\n"), files: all.flatMap((item) => item.files || []), picks: all.flatMap((item) => item.picks || []), quote: all.find((item) => item.quote)?.quote || "" });
}
