import { same } from "./edits";
import { refuse } from "./refuse";
import { clip } from "./values";

// The form's own title and description.

export function planBasics(row, input) {
  const given = {
    ...(input.title === undefined ? {} : { title: input.title.replace(/\s+/g, " ").trim() }),
    ...(input.description === undefined ? {} : { description: input.description.trim() }),
  };
  if (!Object.keys(given).length) throw refuse("Say what to change. This takes: title, description.");
  if (given.title === "") throw refuse("A form needs a title.");
  const keys = Object.keys(given).filter((key) => !same(row[key] ?? "", given[key]));
  return {
    target: "basics",
    title: keys.length === 1 ? { title: "Title", description: "Description" }[keys[0]] : "Title and description",
    section: "basics",
    lines: keys.map((key) => ({ text: `${key === "title" ? "Title" : "Description"}: ${given[key] ? clip(given[key], 200) : "cleared"}` })),
    edits: keys.map((key) => ({ path: ["columns", key], value: given[key] })),
  };
}
