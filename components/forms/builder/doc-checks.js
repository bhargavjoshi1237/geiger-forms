import { hasOptions, isInputField } from "@/lib/forms/field-types";
import { checkCustomCss } from "@/lib/forms/custom-css";
import { checkFormula } from "@/lib/forms/formula";
import { JUMP_TO_END, OUTCOME_METRICS, safeHttpUrl, unknownTags } from "@/lib/forms/logic";
import { imageSource, videoSource } from "@/lib/forms/media";

// Pre-publish checks, version diffs and the doc signature hash used by co-editing.

function refKeys(fields) {
  const keys = new Set();
  for (const f of fields) {
    keys.add(String(f.id).toLowerCase());
    if (f.title) keys.add(f.title.toLowerCase().trim());
    if (f.label) keys.add(String(f.label).toLowerCase().trim());
  }
  return keys;
}

export function formulaRefs(formula) {
  return [...String(formula || "").matchAll(/\{([^}]+)\}/g)].map((m) => m[1].trim());
}

// Response metrics a branch can test right now: the score while scoring or a quiz is on, the quiz result while a quiz is on.
export function offeredMetrics(settings) {
  const quiz = Boolean(settings?.quiz?.enabled);
  return OUTCOME_METRICS.filter((m) => (m.id === "__quiz" ? quiz : quiz || settings?.scoringEnabled));
}

// True when a non-empty URL template can't resolve to an absolute http(s) URL, whatever its merge tags hold.
export function isInvalidUrlTemplate(template) {
  const value = String(template || "").trim();
  return Boolean(value) && !safeHttpUrl(value.replace(/\{[^}]+\}/g, "x"));
}

// What people would read when a text holds a tag nothing fills in.
export function tagProblem(about, texts, fields) {
  const tags = unknownTags(texts.filter(Boolean).join("\n"), fields);
  return tags.length ? `${about} uses ${tags.map((tag) => `{${tag}}`).join(", ")}, which isn't the name of a question, so people see it as written.` : "";
}

// Returns [{ id, fieldId?, message }] — problems a respondent would hit on the live form.
export function collectWarnings({ fields, settings }) {
  const warnings = [];
  const ids = new Set(fields.map((f) => f.id));
  const keys = refKeys(fields);
  const included = fields.filter((f) => f.included !== false);
  const name = (f) => `“${f.title || "Untitled"}”`;

  if (!included.some((f) => isInputField(f.type))) {
    warnings.push({ id: "empty", message: "The form has no questions yet." });
  }

  const cssError = checkCustomCss(settings?.customCss).error;
  if (cssError) warnings.push({ id: "custom-css", message: `Custom CSS is ignored until it's fixed: ${cssError}` });

  for (const f of included) {
    if (hasOptions(f.type) && (f.options || []).filter(Boolean).length === 0) {
      warnings.push({ id: `opts-${f.id}`, fieldId: f.id, message: `${name(f)} has no choices.` });
    }
    if (f.type === "matrix" && !(f.config?.rows || []).length) {
      warnings.push({ id: `rows-${f.id}`, fieldId: f.id, message: `${name(f)} has no rows.` });
    }
    if (f.type === "repeater" && !(f.config?.subFields || []).length) {
      warnings.push({ id: `subs-${f.id}`, fieldId: f.id, message: `${name(f)} has no sub-fields.` });
    }
    if (f.type === "calculated") {
      const err = !f.formula?.trim() ? "is missing a formula" : checkFormula(f.formula);
      if (err) warnings.push({ id: `formula-${f.id}`, fieldId: f.id, message: `${name(f)} ${err.startsWith("is ") ? err : `has a formula error: ${err}`}.` });
      const unknown = formulaRefs(f.formula).filter((r) => !keys.has(r.toLowerCase()));
      if (unknown.length) {
        warnings.push({ id: `refs-${f.id}`, fieldId: f.id, message: `${name(f)} references unknown field${unknown.length > 1 ? "s" : ""} ${unknown.map((u) => `{${u}}`).join(", ")}.` });
      }
    }
    if (f.type === "product" && !(Number(f.config?.price) > 0)) {
      warnings.push({ id: `price-${f.id}`, fieldId: f.id, message: `${name(f)} has no price.` });
    }
    if ((f.type === "picture" || f.type === "multipicture") && (f.options || []).some((o) => !imageSource(f.config?.images?.[o]?.url))) {
      warnings.push({ id: `pictures-${f.id}`, fieldId: f.id, message: `${name(f)} has choices without a picture.` });
    }
    if (f.type === "image" && !imageSource(f.config?.url)) {
      warnings.push({ id: `image-${f.id}`, fieldId: f.id, message: `${name(f)} has no image, so it's hidden.` });
    }
    if (f.type === "video" && !videoSource(f.config?.url)) {
      warnings.push({ id: `video-${f.id}`, fieldId: f.id, message: `${name(f)} needs a YouTube, Vimeo or .mp4 link, so it's hidden.` });
    }
    const tags = tagProblem(name(f), [f.label, f.hint], fields);
    if (tags) warnings.push({ id: `tags-${f.id}`, fieldId: f.id, message: tags });
    for (const rule of f.jumps || []) {
      if (!rule.conditions?.length) warnings.push({ id: `jump-empty-${rule.id}`, fieldId: f.id, message: `${name(f)} has a jump rule with no conditions, so it never runs.` });
      if (rule.to !== JUMP_TO_END && !ids.has(rule.to)) warnings.push({ id: `jump-target-${rule.id}`, fieldId: f.id, message: `${name(f)} has a jump rule pointing at a deleted question.` });
    }
    const broken = (f.conditions || []).filter((c) => c.fieldId && !ids.has(c.fieldId));
    if (broken.length) {
      warnings.push({ id: `cond-${f.id}`, fieldId: f.id, message: `${name(f)} has ${broken.length} condition${broken.length > 1 ? "s" : ""} on a deleted field.` });
    }
    const incomplete = (f.conditions || []).filter((c) => !c.fieldId);
    if (incomplete.length) {
      warnings.push({ id: `cond-empty-${f.id}`, fieldId: f.id, message: `${name(f)} has a condition with no field selected (ignored).` });
    }
  }

  const endingTags = settings?.thankYouType === "redirect" ? "" : tagProblem("The ending", [settings?.thankYouTitle, settings?.thankYouText], fields);
  if (endingTags) warnings.push({ id: "ending-tags", message: endingTags });

  if (settings?.thankYouType === "redirect" && isInvalidUrlTemplate(settings.thankYouUrl)) {
    warnings.push({ id: "redirect-url", message: "The redirect URL must start with http:// or https://, so it's ignored." });
  }

  if (settings?.branchingEnabled) {
    const offered = new Set(offeredMetrics(settings).map((m) => m.id));
    for (const b of settings.branches || []) {
      const conds = b.conditions || [];
      if (conds.length === 0) warnings.push({ id: `branch-${b.id}`, message: `Branch “${b.name || "Untitled"}” has no conditions, so it never matches.` });
      else if (conds.some((c) => c.fieldId && !c.fieldId.startsWith("__") && !ids.has(c.fieldId))) {
        warnings.push({ id: `branch-ref-${b.id}`, message: `Branch “${b.name || "Untitled"}” references a deleted field.` });
      }
      const metric = OUTCOME_METRICS.find((m) => !offered.has(m.id) && conds.some((c) => c.fieldId === m.id));
      if (metric) {
        warnings.push({
          id: `branch-metric-${b.id}`,
          message: `Branch “${b.name || "Untitled"}” tests “${metric.title}”, which needs ${metric.id === "__quiz" ? "a quiz" : "scoring or a quiz"} turned on, so that condition never matches.`,
        });
      }
      const branchTags = b.ending?.enabled ? tagProblem(`The ending of branch “${b.name || "Untitled"}”`, [b.ending.title, b.ending.text], fields) : "";
      if (branchTags) warnings.push({ id: `branch-tags-${b.id}`, message: branchTags });
      if (b.ending?.enabled && (isInvalidUrlTemplate(b.ending.buttonUrl) || isInvalidUrlTemplate(b.ending.redirectUrl))) {
        warnings.push({ id: `branch-url-${b.id}`, message: `Branch “${b.name || "Untitled"}” has an ending link that isn't http(s), so it's ignored.` });
      }
    }
  }
  return warnings;
}

// What restoring `target` would do to `current`: fields added / removed / changed, settings keys changed.
export function diffDocs(current, target) {
  const cur = new Map(current.fields.map((f) => [f.id, f]));
  const next = new Map(target.fields.map((f) => [f.id, f]));
  const added = [...next.values()].filter((f) => !cur.has(f.id));
  const removed = [...cur.values()].filter((f) => !next.has(f.id));
  const changed = [...next.values()].filter((f) => cur.has(f.id) && JSON.stringify(cur.get(f.id)) !== JSON.stringify(f));
  const settingKeys = new Set([...Object.keys(current.settings || {}), ...Object.keys(target.settings || {})]);
  const settingsChanged = [...settingKeys].filter(
    (k) => k in (target.settings || {}) && JSON.stringify(current.settings?.[k]) !== JSON.stringify(target.settings?.[k]),
  );
  const reordered =
    added.length === 0 &&
    removed.length === 0 &&
    current.fields.map((f) => f.id).join() !== target.fields.map((f) => f.id).join();
  return { added, removed, changed, settingsChanged, reordered };
}

// Cheap stable hash of the serialized doc, broadcast to co-editors after each save.
export function hashString(text) {
  let h = 5381;
  for (let i = 0; i < text.length; i += 1) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
