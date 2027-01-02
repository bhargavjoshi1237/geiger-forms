"use client";

import { CornerUpLeft, FileText, ImageIcon, SquareDashedMousePointer } from "lucide-react";

import { cn } from "@/lib/utils";
import { QuietButton } from "./parts";
import { CopyButton } from "./reply-actions";

// `picked` is a part of the form instead of a file.
export function FileTile({ name, picked }) {
  const Icon = picked ? SquareDashedMousePointer : /\.pdf$/i.test(name) ? FileText : ImageIcon;
  return <span className="flex size-6 shrink-0 items-center justify-center rounded-[5px] bg-surface-hover text-muted-foreground"><Icon className="size-3.5" aria-hidden="true" /></span>;
}

// Beside the bubble's last line, while the pointer is over it. Its `after` fills the gap, so the pointer can cross it. Touch screens can't hover, so there it stays.
const COPY = "absolute bottom-1 right-full mr-2 after:absolute after:inset-y-0 after:left-full after:w-2 after:content-[''] opacity-0 transition-opacity focus-visible:opacity-100 group-hover/message:opacity-100 [@media(hover:none)]:opacity-100";

// `waiting` says when a message that hasn't gone out yet will. `onRetry` sends one that failed again.
export function PersonMessage({ text, quote = "", picks = [], files = [], waiting = "", unsent = false, onRetry }) {
  return (
    <div className="flex flex-col items-end gap-1.5">
      {quote ? (
        <blockquote className="flex max-w-[84%] items-start gap-2 text-xs leading-[18px] text-text-secondary">
          <CornerUpLeft className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span className="line-clamp-3 min-w-0 break-words">{quote}</span>
        </blockquote>
      ) : null}
      {[...picks.map((name) => ({ name, picked: true })), ...files.map((name) => ({ name }))].map(({ name, picked }, i) => (
        <span key={`${name}-${i}`} className="flex h-9 max-w-[84%] items-center gap-2 rounded-[10px] border border-border bg-surface-card pl-2 pr-3 text-[13px] text-foreground">
          <FileTile name={name} picked={picked} />
          <span className="truncate">{picked ? <span className="sr-only">Selected on the form: </span> : null}{name}</span>
        </span>
      ))}
      {text ? (
        <div className={cn("group/message relative max-w-[84%] rounded-[14px] rounded-br px-3.5 py-2.5 text-sm leading-[21px]", waiting ? "bg-surface-card text-muted-foreground" : "bg-surface-hover text-foreground")}>
          <p className="whitespace-pre-wrap break-words">{text}</p>
          <CopyButton text={text} label="Copy Message" className={COPY} />
        </div>
      ) : null}
      {waiting ? <span className="text-xs leading-[18px] text-text-secondary">{waiting}</span> : null}
      {unsent ? (
        <span className="flex min-h-7 items-center gap-1 text-xs text-destructive-text">Not sent{onRetry ? <QuietButton onClick={onRetry}>Try Again</QuietButton> : null}</span>
      ) : null}
    </div>
  );
}
