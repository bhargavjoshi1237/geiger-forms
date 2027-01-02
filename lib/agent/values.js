import { safeHttpUrl } from "@/lib/forms/logic";
import { imageSource, videoSource } from "@/lib/forms/media";
import { refuse } from "./refuse";
import { coerce } from "./validate";

// One setting's value: what it may be, in words, the check on what the assistant sent, and how it reads back.

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const HEX = /^#[0-9a-f]{6}$/i;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const MOST_TEXT = { text: 300, textarea: 5000 };
const MOST_ITEMS = 100;
export const blank = (value) => value === null || value === undefined || value === "";
const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

export const clip = (text, max) => {
  const line = String(text ?? "").replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
};

// Dates such as 2027-02-31 pass a pattern and still don't exist.
export function realDate(value) {
  const at = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === value;
}

function realZone(name) {
  try {
    return new Intl.DateTimeFormat("en", { timeZone: name }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

const range = ({ min, max }) => [min != null ? `from ${min}` : "", max != null ? `up to ${max}` : ""].filter(Boolean).join(" ");

export function takes(field) {
  const kinds = {
    text: "text", textarea: "long text", switch: "true or false", list: "list of text", days: `list of ${DAYS.join(", ")}`, url: "web address", video: "YouTube, Vimeo or .mp4 address",
    date: "YYYY-MM-DD", clock: "HH:MM in 24 hours", zone: "Area/City, such as Europe/London", colour: "hex colour such as #0ea5e9", code: "three letters, such as eur",
    number: `${field.whole === false ? "number" : "whole number"} ${range(field)}`.trim(),
  };
  return field.type === "select" ? `one of ${field.options.map((option) => `${option.value}${option.label && option.label.toLowerCase() !== String(option.value).toLowerCase() ? ` (${option.label})` : ""}`).join(", ")}` : kinds[field.type] || field.type;
}

const SWITCH = { on: true, yes: true, off: false, no: false };

function pickOption(field, value) {
  const wanted = String(value ?? "").trim().toLowerCase();
  const option = field.options.find((item) => String(item.value).toLowerCase() === wanted) || field.options.find((item) => String(item.label).toLowerCase() === wanted);
  if (!option) throw refuse(`${field.key} must be ${takes(field)}.`);
  return option.value;
}

function number(field, raw) {
  const value = coerce("number", raw);
  if (typeof value !== "number" || !Number.isFinite(value)) throw refuse(`${field.key} must be a ${takes(field)}.${field.ask ? " If the person hasn't said, ask them." : ""}`);
  if (field.whole !== false && !Number.isInteger(value)) throw refuse(`${field.key} must be a whole number.`);
  if ((field.min != null && value < field.min) || (field.max != null && value > field.max)) throw refuse(`${field.key} must be a ${takes(field)}.`);
  return value;
}

function list(field, raw) {
  const value = coerce("array", raw);
  if (!Array.isArray(value) || value.length > MOST_ITEMS) throw refuse(`${field.key} must be a ${takes(field)}, ${MOST_ITEMS} at most.`);
  const texts = value.map((item) => String(coerce("string", item) ?? "").trim()).filter(Boolean);
  if (texts.some((item) => item.length > 300)) throw refuse(`Each of ${field.key} can be at most 300 characters.`);
  return [...new Set(texts)];
}

// A web address that is safe to put on a public page. Merge tags such as {score} may stand in for part of it.
export function webAddress(key, raw) {
  const value = String(raw ?? "").trim();
  if (!value) return "";
  if (value.length > 2000 || !safeHttpUrl(value.replace(/\{[^}]+\}/g, "x"))) throw refuse(`${key} must be a full web address starting with https://.`);
  return value;
}

export function pictureAddress(key, raw) {
  const value = webAddress(key, raw);
  if (!value || !imageSource(value)) throw refuse(`${key} must be the full web address of a picture.`);
  return value;
}

export function cleanValue(field, raw) {
  const cleared = blank(raw);
  switch (field.type) {
    case "select":
      return pickOption(field, raw);
    case "switch": {
      const value = SWITCH[String(raw).toLowerCase()] ?? coerce("boolean", raw);
      if (typeof value !== "boolean") throw refuse(`${field.key} must be true or false.`);
      return value;
    }
    case "number":
      return cleared && field.empty !== undefined ? field.empty : number(field, raw);
    case "list":
      return list(field, raw);
    case "days": {
      const picked = list(field, raw).map((day) => DAYS.findIndex((name) => day.toLowerCase().startsWith(name.toLowerCase())));
      if (picked.includes(-1) || !picked.length) throw refuse(`${field.key} must be a ${takes(field)}.`);
      return picked.toSorted((a, b) => a - b);
    }
    case "date":
      if (!cleared && !realDate(String(raw))) throw refuse(`${field.key} must be a real date such as 2027-05-05.`);
      return cleared ? "" : String(raw);
    case "clock":
      if (!CLOCK.test(String(raw))) throw refuse(`${field.key} must be one time such as 09:00.`);
      return String(raw);
    case "zone": {
      const zone = String(raw ?? "").includes("/") || String(raw).toUpperCase() === "UTC" ? realZone(String(raw).trim().replace(/\s+/g, "_")) : null;
      if (!zone) throw refuse(`${field.key} must be a time zone as area and city, such as Europe/London.`);
      return zone;
    }
    case "colour":
      if (!cleared && !HEX.test(String(raw))) throw refuse(`${field.key} must be a hex colour such as #0ea5e9.`);
      return cleared ? "" : String(raw).toLowerCase();
    case "code":
      if (!/^[a-z]{3}$/i.test(String(raw ?? ""))) throw refuse(`${field.key} must be a currency code such as eur.`);
      return String(raw).toLowerCase();
    case "url":
      return webAddress(field.key, raw);
    case "video": {
      const value = webAddress(field.key, raw);
      if (value && !videoSource(value)) throw refuse(`${field.key} must be a YouTube, Vimeo or .mp4 address.`);
      return value;
    }
    default: {
      const value = cleared ? "" : coerce("string", raw);
      const most = field.most || MOST_TEXT[field.type] || MOST_TEXT.text;
      if (typeof value !== "string") throw refuse(`${field.key} must be text.`);
      if (value.length > most) throw refuse(`${field.key} can be at most ${most} characters.`);
      return field.type === "textarea" ? value.trim() : value.replace(/\s+/g, " ").trim();
    }
  }
}

// Unknown names are answered with the real ones, so the next try can be right.
export function cleanFields(about, fields, input) {
  return Object.fromEntries(Object.entries(input).map(([key, raw]) => {
    const field = fields.find((item) => item.key === key);
    if (!field) throw refuse(`${about} has no "${clip(key, 60)}". It has: ${fields.map((item) => item.key).join(", ") || "nothing to set"}.`);
    return [key, cleanValue(field, raw)];
  }));
}

const format = (options) => (date) => new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
export const longDate = format({ day: "numeric", month: "long", year: "numeric" });
export const weekday = format({ weekday: "long" });

// How a value reads, to the assistant and in the list of changes.
export function show(field, value, { max = 80, whole = false } = {}) {
  if (field.type === "switch") return value === true ? "on" : "off";
  if (field.type === "days") return Array.isArray(value) ? value.map((day) => DAYS[day]).join(", ") : "not set";
  if (Array.isArray(value)) return value.length ? clip(value.join(", "), max) : "none";
  if (blank(value)) return field.none || "not set";
  if (field.type === "select") return field.options.find((option) => String(option.value) === String(value))?.label ?? String(value);
  if (isObject(value)) return "set";
  return whole ? String(value).slice(0, max) : clip(value, max);
}

export const told = (field, value, options) => (field.type === "date" && value ? longDate(value) : blank(value) && !field.none ? "cleared" : show(field, value, options));
