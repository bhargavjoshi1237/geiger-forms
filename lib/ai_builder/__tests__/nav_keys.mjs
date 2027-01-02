import { readFileSync } from "node:fs";

// The form settings' own section keys, read from the source because that file holds components.
const source = readFileSync(new URL("../../../components/internal/screens/forms/forms/form_sections.jsx", import.meta.url), "utf8");
export const NAV_GROUPS_KEYS = [...source.matchAll(/\{ key: "([a-z-]+)", label:/g)].map((match) => match[1]);
