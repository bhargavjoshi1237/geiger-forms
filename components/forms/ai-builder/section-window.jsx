"use client";

import { useEffect, useRef } from "react";
import { ExternalLink, X } from "lucide-react";
import { BuilderCanvas } from "@/components/forms/builder/builder-canvas";
import { DesignSection } from "@/components/forms/builder/design-section";
import { HistorySection } from "@/components/forms/builder/history-section";
import { BranchesSection, ScheduleSection, SubmissionSection, TriageSection } from "@/components/forms/builder/sidebar-sections";
import { ScreensSection } from "@/components/internal/screens/forms/forms/sections/screens";
import { Button } from "@geiger/ui/button";
import { Input } from "@geiger/ui/input";
import { Field } from "@geiger/ui/screen-kit";
import { Textarea } from "@geiger/ui/textarea";
import { findScreen } from "@/lib/ai_builder/sections";
import { cn } from "@/lib/utils";

const MARGIN = 12;

// Dragged by its title bar, and kept inside the preview it floats over. Nothing here goes through React, because drawing the section again on every move is what makes a drag lag.
function useDrag(onDragging) {
  const box = useRef(null);
  const offset = useRef({ x: 0, y: 0 });
  const from = useRef(null);

  const onPointerDown = (e) => {
    if (e.button !== 0 || e.target.closest("button")) return;
    const area = box.current.parentElement.getBoundingClientRect();
    const now = box.current.getBoundingClientRect();
    from.current = {
      x: e.clientX, y: e.clientY, by: { x: 0, y: 0 },
      minX: area.left + MARGIN - now.left, maxX: area.right - MARGIN - now.right,
      minY: area.top + MARGIN - now.top, maxY: area.bottom - 56 - now.top,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
    box.current.style.willChange = "transform";
    onDragging(true);
  };
  const onPointerMove = (e) => {
    const start = from.current;
    if (!start) return;
    const clamp = (value, min, max) => Math.min(Math.max(value, Math.min(min, 0)), Math.max(max, 0));
    start.by = { x: clamp(e.clientX - start.x, start.minX, start.maxX), y: clamp(e.clientY - start.y, start.minY, start.maxY) };
    box.current.style.transform = `translate3d(${start.by.x}px, ${start.by.y}px, 0)`;
  };
  // Once it's put down the place becomes an offset, because a transform would trap the full-screen views some sections open.
  const onPointerUp = () => {
    if (!from.current) return;
    const { x, y } = from.current.by;
    from.current = null;
    offset.current = { x: offset.current.x + x, y: offset.current.y + y };
    box.current.style.setProperty("--dx", `${offset.current.x}px`);
    box.current.style.setProperty("--dy", `${offset.current.y}px`);
    box.current.style.transform = "";
    box.current.style.willChange = "";
    onDragging(false);
  };
  return { box, handle: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp } };
}

// Each section is the editor's own, so a change by hand works the same here.
const SECTIONS = {
  basics: ({ form, onDetails }) => (
    <div className="grid gap-4">
      <Field label="Title" htmlFor="ai-form-title"><Input id="ai-form-title" value={form.title} onChange={(e) => onDetails({ title: e.target.value })} placeholder="e.g. Partner application" /></Field>
      <Field label="Description" htmlFor="ai-form-description" hint="Shown under the form title."><Textarea id="ai-form-description" rows={4} value={form.description} onChange={(e) => onDetails({ description: e.target.value })} /></Field>
    </div>
  ),
  questions: ({ canvas }) => <BuilderCanvas {...canvas} />,
  welcome: ({ form, settings, onChange, onNavigate }) => (
    <ScreensSection form={{ title: form.title, fieldDefs: form.fields }} settings={settings} openBuilder={() => onNavigate("outcomes")}
      set={(key, value) => onChange({ [key]: typeof value === "function" ? value(settings[key]) : value }, key)} setGroup={(key, patch) => onChange({ [key]: { ...settings[key], ...patch } }, `${key}:${Object.keys(patch)}`)} />
  ),
  ending: ({ settings, onChange }) => <SubmissionSection settings={settings} onChange={onChange} />,
  outcomes: ({ settings, sources, onChange }) => <BranchesSection settings={settings} sources={sources} onChange={onChange} />,
  scoring: ({ settings, form, onChange, onNavigate }) => <TriageSection settings={settings} fields={form.fields} onChange={onChange} onSelectField={(id) => onNavigate("questions", id)} />,
  schedule: ({ settings, onChange }) => <ScheduleSection settings={settings} onChange={onChange} />,
  design: ({ settings, form, onChange }) => <DesignSection settings={settings} title={form.title} formId={form.id} projectId={form.projectId} onChange={onChange} />,
  versions: ({ history }) => <HistorySection {...history} />,
};

// One of the editor's own sections in a small window over the preview, so a change can be made without leaving the conversation. Changes save by themselves, as they do in the editor.
export function SectionWindow({ section, byPerson, onDragging, onNavigate, onClose, ...parts }) {
  const { box, handle } = useDrag(onDragging);
  const { label } = findScreen(section);
  const Section = SECTIONS[section];
  // Closed in the middle of a drag, it can't say that the drag ended.
  useEffect(() => () => onDragging(false), [onDragging]);
  useEffect(() => {
    if (byPerson) box.current?.focus({ preventScroll: true });
  }, [box, section, byPerson]);

  const onKeyDown = (e) => {
    // Dialogs a section opens sit outside this box and close themselves.
    if (e.key === "Escape" && box.current.contains(e.target) && !e.defaultPrevented) {
      e.stopPropagation();
      onClose();
    }
  };

  return (
    <div ref={box} role="dialog" aria-label={label} tabIndex={-1} onKeyDown={onKeyDown}
      className="absolute inset-0 z-30 mx-auto flex flex-col overflow-hidden border-border bg-background shadow-xl outline-none animate-in fade-in-0 duration-150 motion-reduce:animate-none lg:bottom-auto lg:left-[calc(0.75rem+var(--dx,0px))] lg:right-[calc(0.75rem-var(--dx,0px))] lg:top-[calc(0.75rem+var(--dy,0px))] lg:max-h-[calc(100%-1.5rem)] lg:max-w-[520px] lg:rounded-xl lg:border">
      <div {...handle} className="flex h-12 shrink-0 touch-none select-none items-center gap-1 border-b border-border/70 pl-4 pr-2 lg:cursor-grab lg:active:cursor-grabbing">
        <h2 className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{label}</h2>
        <Button type="button" size="icon-sm" variant="ghost" className="text-muted-foreground hover:text-foreground" aria-label="Close" title="Close" onClick={onClose}><X /></Button>
      </div>
      <div className={cn("scrollbar-subtle min-h-0 flex-1 overflow-y-auto", section !== "questions" && "p-4 sm:p-5")}>
        {Section ? <Section onNavigate={onNavigate} {...parts} /> : (
          <div className="flex flex-col items-start gap-3">
            <p className="text-sm text-text-secondary">{label} is in the form&apos;s settings. It opens in a new tab, and this chat stays here.</p>
            <Button type="button" size="sm" onClick={() => onNavigate(section)}><ExternalLink />Open {label}</Button>
          </div>
        )}
      </div>
    </div>
  );
}
