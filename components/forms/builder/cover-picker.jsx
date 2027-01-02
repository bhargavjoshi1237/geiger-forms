"use client";

import { cn } from "@/lib/utils";
import { ImageInput } from "@/components/forms/image-input";
import { HEX_RE } from "@/components/forms/theme-preview";
import { COVER_GRADIENTS, coverColor } from "./cover-presets";
import { ControlLabel, SubtleNote, ToggleRow } from "./builder-controls";

const SWATCH = "border transition-shadow";
const SWATCH_ON = "border-foreground ring-1 ring-foreground";
const SWATCH_OFF = "border-border-strong hover:border-foreground";

// Gradient presets plus a plain-colour picker; `value` is a preset id, a hex or "".
export function ColorSwatches({ value, accent = "", label, onPick, className, swatchClassName }) {
  const color = coverColor({ coverGradient: value });
  const startColor = color || (HEX_RE.test(accent) ? accent : "#6366f1");

  return (
    <div role="group" aria-label={label} className={className}>
      {COVER_GRADIENTS.map((g) => (
        <button
          key={g.id}
          type="button"
          title={g.label}
          aria-label={`${g.label} gradient`}
          aria-pressed={value === g.id}
          onClick={() => onPick(g.id)}
          style={{ background: g.css }}
          className={cn(SWATCH, "outline-none focus-visible:ring-2 focus-visible:ring-ring", value === g.id ? SWATCH_ON : SWATCH_OFF, swatchClassName)}
        />
      ))}
      <label
        title="Plain colour"
        style={{ background: color || "conic-gradient(red,yellow,lime,aqua,blue,magenta,red)" }}
        className={cn(SWATCH, "relative block cursor-pointer has-focus-visible:ring-2 has-focus-visible:ring-ring", color ? SWATCH_ON : SWATCH_OFF, swatchClassName)}
      >
        <input type="color" aria-label="Plain colour" value={startColor} onClick={() => !color && onPick(startColor)} onChange={(e) => onPick(e.target.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" />
      </label>
    </div>
  );
}

// Cover settings in the Design panel; the canvas edits the same values through CoverBar.
export function CoverPicker({ formId, settings, onChange }) {
  const enabled = settings.coverStyle === "cover";
  const url = settings.coverUrl || "";

  return (
    <div className="space-y-3">
      <ToggleRow label="Cover" checked={enabled} onCheckedChange={(on) => onChange({ coverStyle: on ? "cover" : "none" })} className="py-0" />

      {enabled ? (
        <>
          {url ? null : (
            <div className="space-y-1.5">
              <ControlLabel>Colour</ControlLabel>
              <ColorSwatches label="Cover colour" value={settings.coverGradient || COVER_GRADIENTS[0].id} accent={settings.theme?.accent} onPick={(coverGradient) => onChange({ coverGradient })} className="grid grid-cols-7 gap-1.5" swatchClassName="h-8 rounded-md" />
            </div>
          )}
          <div className="space-y-1.5">
            <ControlLabel>Image</ControlLabel>
            <ImageInput compact formId={formId} value={url} onChange={(coverUrl) => onChange({ coverUrl })} placeholder="https://images.example.com/cover.jpg" label="cover image" />
          </div>
          {url ? null : <SubtleNote>Upload or link a photo, or pick a colour.</SubtleNote>}
        </>
      ) : null}
    </div>
  );
}
