"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@geiger/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@geiger/ui/dialog";
import { Input } from "@geiger/ui/input";
import { Field } from "@geiger/ui/screen-kit";

// Asks for a version's name. `onSubmit(name)` resolves true once it is saved, and only then the dialog closes.
export function VersionDialog({ open, description, onSubmit, onClose }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const close = () => {
    setName("");
    onClose();
  };
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    const done = await onSubmit(name.trim());
    setBusy(false);
    if (done) close();
  };
  return (
    <Dialog open={open} onOpenChange={(next) => !next && !busy && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Save as Version</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          <Field label="Version name" hint="Optional. It gets a number either way." htmlFor="version-name">
            <Input id="version-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="e.g. Before the new questions" autoFocus />
          </Field>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={close} disabled={busy}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : null}Save Version</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
