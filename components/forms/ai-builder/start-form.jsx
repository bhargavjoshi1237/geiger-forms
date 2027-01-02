"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@geiger/ui/button";
import { DialogFooter } from "@geiger/ui/dialog";
import { Field } from "@geiger/ui/screen-kit";
import { Textarea } from "@geiger/ui/textarea";
import { MAX_WORDS } from "@/lib/ai_builder/message";
import { AttachButton, FileChips, acceptFiles } from "./composer";

// The first message to the assistant, written before there is a form. `onBuild` makes the form and resolves true once the builder opens.
export function StartForm({ busy, setBusy, onBuild, onClose }) {
  const [text, setText] = useState("");
  const [files, setFiles] = useState([]);

  const submit = async (e) => {
    e.preventDefault();
    if (!text.trim() && !files.length) {
      toast.error("Describe the form, or attach a picture or PDF.");
      return;
    }
    setBusy(true);
    const ok = await onBuild({ text, files });
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      <Field label="What is the form for?" htmlFor="ai-brief" hint="Leave out what you don't know yet. You'll be asked, not guessed for.">
        <Textarea id="ai-brief" rows={6} maxLength={MAX_WORDS} autoFocus value={text} disabled={busy} onChange={(e) => setText(e.target.value)}
          placeholder="e.g. A partner application: company, website, contact person, what they want to build with us, and a file upload. Or paste a link." />
      </Field>
      <div className="-mt-1 flex flex-wrap items-center gap-2">
        <AttachButton label="Attach a Picture or PDF" disabled={busy} onFiles={(incoming) => setFiles((prev) => acceptFiles(prev, incoming))} />
        <FileChips className="p-0" files={files} onRemove={(index) => setFiles((prev) => prev.filter((_, i) => i !== index))} />
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : null}Start Building</Button>
      </DialogFooter>
    </form>
  );
}
