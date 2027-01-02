"use client";

import { memo, useRef } from "react";
import { ChevronDown, Columns2, Copy, EyeOff, GitBranch, GripVertical, Lock, Trash2, Trophy } from "lucide-react";
import { ActionMenu } from "@geiger/ui/action-menu";
import { Button } from "@geiger/ui/button";
import { Input } from "@geiger/ui/input";
import { cn } from "@/lib/utils";
import { getFieldType, isInputField } from "@/lib/forms/field-types";
import { FieldTypeIcon } from "./builder-controls";
import { FieldSettings } from "./field-settings";

// These types already show their own text as the summary, so they get no separate question line.
const SELF_SUMMARISED = new Set(["heading", "content", "statement", "image", "video", "calculated"]);

function Summary({ field }) {
  const meta = getFieldType(field.type);
  if (field.type === "heading") return <p className="truncate text-xs text-text-secondary">{field.label || "Section heading"}</p>;
  if (field.type === "content") return <p className="line-clamp-2 text-xs text-text-secondary">{field.hint || "Empty text block"}</p>;
  if (field.type === "statement") return <p className="truncate text-xs text-text-secondary">{field.label || field.hint || "Empty statement"}</p>;
  if (field.type === "image" || field.type === "video") {
    return <p className="truncate text-xs text-text-tertiary">{meta.label} · {field.config?.url || (field.type === "image" ? "no image yet" : "no video link yet")}</p>;
  }
  if (field.type === "calculated") return <p className="truncate font-mono text-xs text-sky-600 dark:text-sky-400">= {field.formula || "no formula yet"}</p>;
  const options = (field.options || []).filter(Boolean);
  return (
    <p className="truncate pl-px text-xs text-text-tertiary">
      {meta.label}
      {options.length ? ` · ${options.slice(0, 4).join(", ")}${options.length > 4 ? ` +${options.length - 4}` : ""}` : ""}
      {field.placeholder ? ` · “${field.placeholder}”` : ""}
    </p>
  );
}

// Quiet icon + text markers on the card's meta line.
function FieldMarkers({ field, graded }) {
  const conditions = field.conditions?.length || 0;
  const markers = [
    conditions && { key: "logic", icon: GitBranch, text: `${conditions} ${conditions === 1 ? "condition" : "conditions"}`, title: "Shown only when its conditions are met" },
    field.sensitive && { key: "ephi", icon: Lock, text: "ePHI", className: "text-amber-700 dark:text-amber-400" },
    graded && { key: "quiz", icon: Trophy, text: "Quiz" },
    field.width && field.width !== "full" && { key: "width", icon: Columns2, text: `${field.width[0].toUpperCase()}${field.width.slice(1)} width` },
  ].filter(Boolean);
  if (!markers.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-text-secondary">
      {markers.map(({ key, icon: Icon, text, title, className }) => (
        <span key={key} title={title} className={cn("inline-flex items-center gap-1", className)}>
          <Icon className="size-3" aria-hidden="true" />
          {text}
        </span>
      ))}
    </div>
  );
}

// One field on the canvas: compact summary, expanding to its settings when selected.
export const FieldCard = memo(function FieldCard({
  field,
  number,
  selected,
  sources,
  sourcesBefore,
  allFields,
  formId,
  scoring,
  quiz,
  currency,
  onSelect,
  onChange,
  onDuplicate,
  onDelete,
  onToggleIncluded,
  onDragHandleStart,
  onDragEnd,
  dragging,
}) {
  const cardRef = useRef(null);
  const change = (patch) => onChange(field.id, patch);
  const changeTitle = (title) => onChange(field.id, field.label === field.title && isInputField(field.type) ? { title, label: title } : { title });
  const graded = quiz && field.correctAnswer != null && field.correctAnswer !== "";

  return (
    <div
      ref={cardRef}
      data-field-id={field.id}
      onClick={() => !selected && onSelect(field.id)}
      className={cn(
        "group relative rounded-xl border bg-surface-subtle px-4 py-3 shadow-sm transition-[border-color,box-shadow,opacity] duration-150",
        selected ? "border-border-strong ring-1 ring-border-strong" : "cursor-pointer border-border hover:border-border-strong",
        dragging && "opacity-30",
      )}
    >
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        draggable
        aria-label={`Drag ${field.title}`}
        onDragStart={(e) => {
          if (cardRef.current) e.dataTransfer.setDragImage(cardRef.current, 24, 24);
          onDragHandleStart(e, field.id);
        }}
        onDragEnd={onDragEnd}
        onClick={(e) => e.stopPropagation()}
        className="absolute -left-8 top-[18px] h-auto w-auto cursor-grab rounded p-1 text-text-tertiary opacity-0 transition-opacity hover:bg-transparent hover:text-muted-foreground focus-visible:opacity-100 group-hover:opacity-100 active:cursor-grabbing"
      >
        <GripVertical className="h-4 w-4" />
      </Button>

      <div className="flex items-center gap-3">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-border bg-surface-card text-text-secondary">
          <FieldTypeIcon type={field.type} className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center">
            {number ? <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">{number}.</span> : null}
            {/* Inline title sized to its text so the required mark follows it; `size` covers browsers without field-sizing. */}
            <Input
              value={field.title}
              size={Math.max(field.title?.length || 0, 8)}
              onChange={(e) => changeTitle(e.target.value)}
              onFocus={() => onSelect(field.id)}
              aria-label="Field name"
              className="field-sizing-content w-auto min-w-16 max-w-full border-transparent bg-transparent px-1 py-0.5 text-sm font-semibold leading-5 text-foreground shadow-none hover:border-border focus-visible:border-border focus-visible:ring-0 md:text-sm"
            />
            {field.required ? (
              <span title="Required" className="shrink-0 text-sm font-semibold leading-5 text-red-600 dark:text-red-400">
                <span aria-hidden="true">*</span>
                <span className="sr-only">Required</span>
              </span>
            ) : null}
          </div>
          {!selected && !SELF_SUMMARISED.has(field.type) && field.label && field.label !== field.title ? <p className="mt-0.5 truncate pl-px text-xs text-text-secondary">{field.label}</p> : null}
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5">
            {!selected ? <div className="min-w-0 max-w-full"><Summary field={field} /></div> : null}
            <FieldMarkers field={field} graded={graded} />
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
          <Button type="button" variant="ghost" size="icon-sm" aria-label="Duplicate field" title="Duplicate" onClick={() => onDuplicate(field.id)} className="text-text-secondary opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100">
            <Copy className="h-4 w-4" />
          </Button>
          <ActionMenu
            label="Field actions"
            triggerClassName="text-text-secondary"
            items={[
              { icon: Copy, label: "Duplicate", onSelect: () => onDuplicate(field.id) },
              { icon: EyeOff, label: "Exclude from form", onSelect: () => onToggleIncluded(field.id) },
              { separator: true },
              { icon: Trash2, label: "Delete", destructive: true, onSelect: () => onDelete(field.id) },
            ]}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={selected ? "Collapse field" : "Edit field"}
            aria-expanded={selected}
            onClick={() => onSelect(selected ? null : field.id)}
            className={cn("text-text-secondary", selected && "bg-surface-active text-foreground")}
          >
            <ChevronDown className={cn("h-4 w-4 transition-transform", selected && "rotate-180")} />
          </Button>
        </div>
      </div>

      {selected ? (
        <div className="mt-3 border-t border-border pt-4" onClick={(e) => e.stopPropagation()}>
          <FieldSettings
            field={field}
            onChange={change}
            sources={sources.filter((s) => s.id !== field.id)}
            recallSources={sources.filter((s, i) => i < sourcesBefore || s.type === "hidden")}
            allFields={allFields}
            formId={formId}
            scoring={scoring}
            quiz={quiz}
            currency={currency}
          />
        </div>
      ) : null}
    </div>
  );
});
