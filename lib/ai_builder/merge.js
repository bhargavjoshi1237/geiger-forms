// Brings a form the assistant just changed together with what the person typed meanwhile. `base` is what both started from, and the person's own unsaved edits always win.

// The database hands objects back with their keys in another order.
const sorted = (_key, value) => (value && typeof value === "object" && !Array.isArray(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value);
const text = (value) => JSON.stringify(value ?? null, sorted);
const same = (a, b) => text(a) === text(b);
const byId = (fields) => new Map(fields.map((field) => [field.id, field]));

const pick = (base, local, remote) => (same(local, base) ? remote : local);

function mergeKeys(base = {}, local = {}, remote = {}) {
  const out = {};
  for (const key of new Set([...Object.keys(remote), ...Object.keys(local)])) {
    const value = pick(base[key], local[key], remote[key]);
    if (value !== undefined) out[key] = value;
  }
  return out;
}

// The ids both sides started with, in the order one side has them now.
const orderOf = (fields, known) => fields.map((field) => field.id).filter((id) => known.has(id));

function mergeFields(base = [], local = [], remote = []) {
  const [was, mine, theirs] = [base, local, remote].map(byId);
  const moved = !same(orderOf(local, new Set(orderOf(base, mine))), orderOf(base, mine));
  const theyMoved = !same(orderOf(remote, new Set(orderOf(base, theirs))), orderOf(base, theirs));
  // The side that moved questions sets the order; the other side's new ones follow the question they came after.
  const [lead, other] = moved && !theyMoved ? [local, remote] : [remote, local];
  const ids = lead.map((field) => field.id);
  other.forEach((field, i) => {
    if (ids.includes(field.id)) return;
    const before = other.slice(0, i).findLast((item) => ids.includes(item.id));
    ids.splice(before ? ids.indexOf(before.id) + 1 : 0, 0, field.id);
  });
  return ids.flatMap((id) => {
    const [old, own, next] = [was.get(id), mine.get(id), theirs.get(id)];
    if (!old) return [own ?? next];
    // Taken away on one side: it stays gone, unless the other side changed it since.
    if (!own) return next && !same(next, old) ? [next] : [];
    if (!next) return same(own, old) ? [] : [own];
    return [pick(old, own, next)];
  });
}

export function mergeForm(base, local, remote) {
  if (same(local, base)) return remote;
  return {
    title: pick(base.title, local.title, remote.title),
    description: pick(base.description, local.description, remote.description),
    fields: mergeFields(base.fields, local.fields, remote.fields),
    settings: mergeKeys(base.settings, local.settings, remote.settings),
  };
}
