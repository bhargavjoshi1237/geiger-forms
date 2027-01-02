// One line of a change, as a label and a value for its card. Lines are saved as plain text, so older chats read the same way.

const COLOUR = /^#[0-9a-f]{6}$/i;
// Questions and outcomes come by their quoted name, with what happened to them after it.
const ADDED = /^Added (.+?)(?:, ([^"]+)| (when .+))?$/;
const NAMED = /^"(.+?)"(?:: | (?=when ))(.+)$/;
const WIDE = 46;

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const unquoted = (text) => text.replace(/^"([^"]*)"$/, "$1");

function split(line) {
  if (line.startsWith("Removed ")) return [unquoted(line.slice(8)), "Removed"];
  const added = ADDED.exec(line);
  if (added) return [unquoted(added[1]), added[2] || added[3] ? `Added, ${added[2] || added[3]}` : "Added"];
  const named = NAMED.exec(line);
  if (named) return [named[1], capital(named[2])];
  const at = line.indexOf(": ");
  return at > 0 ? [line.slice(0, at), line.slice(at + 2)] : ["", line];
}

// `wide` values go under their label instead of beside it.
export function detailRow(text) {
  const [label, value] = split(String(text ?? ""));
  return { label, value, colour: COLOUR.test(value) ? value : "", wide: Boolean(label) && label.length + value.length > WIDE };
}
