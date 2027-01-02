"use client";

import { useEffect, useRef, useState } from "react";
import { Link2, Loader2, Palette, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@geiger/ui/button";
import { Input } from "@geiger/ui/input";
import { useImageUpload } from "@/components/forms/image-input";
import { imageSource } from "@/lib/forms/media";
import { MEDIA_TYPES } from "@/lib/supabase/storage";
import { ColorSwatches } from "./cover-picker";
import { COVER_GRADIENTS } from "./cover-presets";

// Icon strip on the canvas cover: the colour and link icons open their control inline, with the cover itself as the preview.
export function CoverBar({ formId, settings, onChange, className }) {
  const fileRef = useRef(null);
  const barRef = useRef(null);
  const colorRef = useRef(null);
  const linkRef = useRef(null);
  const [panel, setPanel] = useState(null); // "color" | "link" | null
  const { uploading, upload } = useImageUpload(formId, (coverUrl) => onChange({ coverUrl }));

  // An image fills the cover, so colours then go to the page behind the form and the image stays.
  const theme = settings.theme || {};
  const onPage = Boolean(settings.coverUrl);
  const pageColor = theme.background === "color" ? theme.backgroundColor || "" : "";
  const colorLabel = onPage ? "Page colour" : "Cover colour";
  const pickColor = (value) => (onPage ? onChange({ theme: { ...theme, background: "color", backgroundColor: value } }, "design:page-color") : onChange({ coverGradient: value }, "design:cover"));

  useEffect(() => {
    if (!panel) return undefined;
    const onPointerDown = (e) => !barRef.current?.contains(e.target) && setPanel(null);
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [panel]);

  const toggle = (next) => setPanel((open) => (open === next ? null : next));
  // Closing unmounts the focused control, so focus goes back to the icon that opened it.
  const close = () => {
    (panel === "link" ? linkRef : colorRef).current?.focus();
    setPanel(null);
  };
  const onKeyDown = (e) => {
    if (e.key !== "Escape" || !panel) return;
    e.stopPropagation();
    close();
  };

  const submitLink = (e) => {
    e.preventDefault();
    const url = new FormData(e.currentTarget).get("url").trim();
    if (url && !imageSource(url)) return toast.error("Enter a valid image link.");
    if (url !== (settings.coverUrl || "")) onChange({ coverUrl: url });
    close();
  };

  return (
    <div ref={barRef} role="toolbar" aria-label="Cover" onKeyDown={onKeyDown} className={className}>
      <div className="flex items-center gap-0.5 rounded-lg border border-border bg-surface-subtle/90 p-1 shadow-sm backdrop-blur">
        {panel === "color" ? <ColorSwatches label={colorLabel} value={onPage ? pageColor : settings.coverGradient || COVER_GRADIENTS[0].id} accent={theme.accent} onPick={pickColor} className="flex items-center gap-1.5 px-1.5" swatchClassName="size-5 rounded-full" /> : null}
        {panel === "link" ? (
          <form onSubmit={submitLink} noValidate>
            <Input
              autoFocus
              name="url"
              type="url"
              defaultValue={settings.coverUrl || ""}
              onFocus={(e) => e.target.select()}
              placeholder="Paste image link"
              aria-label="Cover image link"
              className="w-[188px] border-0 bg-transparent px-2 py-1 text-xs md:text-xs placeholder:text-text-tertiary"
            />
          </form>
        ) : null}
        {panel ? <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" /> : null}
        <Button ref={colorRef} type="button" variant="ghost" size="icon-sm" title={colorLabel} aria-label={colorLabel} aria-expanded={panel === "color"} onClick={() => toggle("color")} className="size-7 aria-expanded:bg-surface-active">
          <Palette className="size-3.5" />
        </Button>
        <Button ref={linkRef} type="button" variant="ghost" size="icon-sm" title="Image link" aria-label="Image link" aria-expanded={panel === "link"} onClick={() => toggle("link")} className="size-7 aria-expanded:bg-surface-active">
          <Link2 className="size-3.5" />
        </Button>
        {formId ? (
          <Button type="button" variant="ghost" size="icon-sm" title="Upload image" aria-label="Upload cover image" disabled={uploading} onClick={() => fileRef.current?.click()} className="size-7">
            {uploading ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
          </Button>
        ) : null}
        <Button type="button" variant="ghost" size="icon-sm" title="Remove cover" aria-label="Remove cover" onClick={() => onChange({ coverStyle: "none" })} className="size-7">
          <Trash2 className="size-3.5" />
        </Button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept={MEDIA_TYPES.join(",")}
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) upload(file);
        }}
      />
    </div>
  );
}
