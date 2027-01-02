"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, ArrowLeft, CheckCircle2, CloudOff, FilePlus2, FileQuestion, Loader2, Redo2, RefreshCw, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import { Separator } from "@geiger/ui/separator";
import { EmptyState, LoadingScreen } from "@geiger/ui/screen-kit";
import { Kbd } from "@geiger/ui/kbd";
import { Button } from "@geiger/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@geiger/ui/tooltip";
import { cn } from "@/lib/utils";
import { mergeForm } from "@/lib/ai_builder/merge";
import { serializeBuilderDoc } from "@/lib/forms/builder";
import { normalizeForm, normalizeSettings, titleFromSlug } from "@/lib/forms/schema";
import { withPrefix } from "@/lib/workspace/base-path";
import { createForm, getFormById, getFormBySlug, setFormStatus, updateForm } from "@/lib/supabase/forms";
import { useVersions } from "@/lib/hooks/use-versions";
import { useCan } from "@/context/rbac-context";
import { useDocHistory } from "@/components/forms/builder/doc-history";
import { canonicalizeFields, convertLegacySteps, createField, duplicateField } from "@/components/forms/builder/field-defaults";
import { collectWarnings, hashString } from "@/components/forms/builder/doc-checks";
import { conditionSources } from "@/components/forms/builder/conditions-editor";
import { BuilderCanvas } from "@/components/forms/builder/builder-canvas";
import { BuilderSidebar } from "@/components/forms/builder/builder-sidebar";
import { BuilderPreview } from "@/components/forms/builder/builder-preview";
import { BuilderTopbarActions } from "@/components/forms/builder/builder-topbar";
import { useAiReady } from "@/components/forms/ai-builder/use-ai-status";
import { useAutosave } from "@/components/forms/builder/use-autosave";
import { useBuilderPresence } from "@/components/forms/builder/use-builder-presence";

const BuilderScreen = dynamic(() => import("@/components/forms/ai-builder/builder-screen").then((m) => m.BuilderScreen), {
  ssr: false,
  loading: () => <LoadingScreen size={72} label="Loading the AI builder" className="absolute inset-0" />,
});

// Editor doc from what autosave stores, in the same shape a loaded form gets.
const docOfPayload = ({ title, description, schema, settings }) => ({ title, description, fields: canonicalizeFields(schema.fields), settings: normalizeSettings(settings) });

// Editor doc from a loaded form; legacy settings.steps become real page breaks once.
function buildDoc(form) {
  const fields = canonicalizeFields(form.fieldDefs);
  const settings = normalizeSettings(form.settings);
  const converted = convertLegacySteps(fields, settings.steps);
  return {
    doc: {
      title: form.title || "",
      description: form.description || "",
      fields: converted || fields,
      settings: converted ? { ...settings, steps: [] } : settings,
    },
    converted: Boolean(converted),
  };
}

function scrollToField(id) {
  requestAnimationFrame(() => {
    document.querySelector(`[data-field-id="${CSS.escape(id)}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  });
}

function insertAt(fields, field, { afterId, beforeId } = {}) {
  const next = [...fields];
  if (beforeId) {
    const i = next.findIndex((f) => f.id === beforeId);
    next.splice(i === -1 ? next.length : i, 0, field);
  } else if (afterId) {
    const i = next.findIndex((f) => f.id === afterId);
    next.splice(i === -1 ? next.length : i + 1, 0, field);
  } else {
    next.push(field);
  }
  return next;
}

// Icon-only autosave indicator; the label lives in the tooltip and for screen readers.
function SaveStatus({ status }) {
  const label = status === "saving" ? "Saving…" : status === "error" ? "Save failed — retrying" : "All changes saved";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span role="status" aria-label={label} tabIndex={0} className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring", status === "error" ? "text-red-600 dark:text-red-400" : "text-text-secondary")}>
          {status === "saving" ? <Loader2 className="h-4 w-4 animate-spin" /> : status === "error" ? <CloudOff className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
        </span>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function IconAction({ label, shortcut, onClick, disabled, children }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={label} onClick={onClick} disabled={disabled} className="text-text-secondary">
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label} <Kbd className="ml-1">{shortcut}</Kbd></TooltipContent>
    </Tooltip>
  );
}

function FormBuilderEditor({ form, backHref }) {
  const [initial] = useState(() => buildDoc(form));
  const baseSettings = form.settings;
  const { doc, set, undo, redo, canUndo, canRedo } = useDocHistory(initial.doc);
  const docRef = useRef(doc);
  useEffect(() => {
    docRef.current = doc;
  }, [doc]);

  // ?field=<id> opens the builder on one question (from the logic map).
  const searchParams = useSearchParams();
  const linkedField = searchParams.get("field");
  // ?ai=1 talks to the assistant instead, next to a live preview.
  const aiReady = useAiReady(form.projectId);
  const wantsAi = searchParams.get("ai") === "1" && Boolean(form.projectId);
  const building = wantsAi && aiReady === true;
  const [selectedId, setSelectedId] = useState(linkedField);
  useEffect(() => {
    if (linkedField) scrollToField(linkedField);
  }, [linkedField]);
  const [previewing, setPreviewing] = useState(false);
  const [status, setStatus] = useState(form.status);
  const [remoteUpdate, setRemoteUpdate] = useState(null);
  const canPublish = useCan("forms.form.publish");

  const serialize = useCallback(
    (d) => serializeBuilderDoc({ title: d.title, description: d.description, fields: d.fields, settings: d.settings, baseSettings }),
    [baseSettings],
  );
  const payload = useMemo(() => serialize(doc), [serialize, doc]);
  const signature = useMemo(() => JSON.stringify(payload), [payload]);
  const [initialSignature] = useState(() => (initial.converted ? "" : JSON.stringify(serialize(initial.doc))));

  // Co-editing: presence avatars plus "saved" broadcasts after each autosave.
  const { others, broadcastSaved } = useBuilderPresence(form.id, {
    onRemoteSave: (msg) => {
      if (!msg?.signature || msg.signature === hashString(signature)) return;
      setRemoteUpdate({ name: msg.name || "Someone", at: msg.at });
    },
  });
  const onSaved = useCallback((sig) => broadcastSaved(hashString(sig)), [broadcastSaved]);
  const { status: saveStatus, dirty, markSaved, flush, hold, getSaved } = useAutosave({ formId: form.id, signature, initialSignature, onSaved });

  // --- Doc edits (all undoable) ---
  const updateSettings = useCallback((patch, key) => set((d) => ({ ...d, settings: { ...d.settings, ...patch } }), key), [set]);
  const updateField = useCallback(
    (id, patch) => set((d) => ({ ...d, fields: d.fields.map((f) => (f.id === id ? { ...f, ...patch } : f)) }), `field:${id}:${Object.keys(patch).sort().join()}`),
    [set],
  );
  const toggleIncluded = useCallback(
    (id) => set((d) => ({ ...d, fields: d.fields.map((f) => (f.id === id ? { ...f, included: f.included === false } : f)) })),
    [set],
  );

  const selectField = useCallback((id) => setSelectedId(id), []);
  const revealField = useCallback(
    (id) => {
      setPreviewing(false);
      setSelectedId(id);
      const field = docRef.current.fields.find((f) => f.id === id);
      if (field?.included === false) toast.message("This field is excluded — turn it back on in the Fields list to show it.");
      scrollToField(id);
    },
    [],
  );

  const insertField = useCallback(
    (type, position = {}) => {
      const field = createField(type, docRef.current.fields);
      set((d) => ({ ...d, fields: insertAt(d.fields, field, position) }));
      setSelectedId(field.id);
      scrollToField(field.id);
    },
    [set],
  );

  const duplicate = useCallback(
    (id) => {
      const source = docRef.current.fields.find((f) => f.id === id);
      if (!source) return;
      const copy = duplicateField(source, docRef.current.fields);
      set((d) => ({ ...d, fields: insertAt(d.fields, copy, { afterId: id }) }));
      setSelectedId(copy.id);
      scrollToField(copy.id);
    },
    [set],
  );

  const remove = useCallback(
    (id) => {
      const field = docRef.current.fields.find((f) => f.id === id);
      set((d) => ({ ...d, fields: d.fields.filter((f) => f.id !== id) }));
      setSelectedId((cur) => (cur === id ? null : cur));
      toast(`${field?.type === "page" ? "Page break" : `“${field?.title || "Field"}”`} deleted`, {
        action: { label: "Undo", onClick: () => undo() },
      });
    },
    [set, undo],
  );

  const move = useCallback(
    (fromId, beforeId) =>
      set((d) => {
        const item = d.fields.find((f) => f.id === fromId);
        if (!item) return d;
        const rest = d.fields.filter((f) => f.id !== fromId);
        return { ...d, fields: insertAt(rest, item, beforeId ? { beforeId } : {}) };
      }),
    [set],
  );

  // Keyboard undo / redo over the whole doc.
  useEffect(() => {
    const handler = (e) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || previewing || building) return;
      // Dialogs (version notes, publish) keep their own native undo.
      if (e.target instanceof Element && e.target.closest('[role="dialog"]')) return;
      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) {
        e.preventDefault();
        undo();
      } else if ((key === "z" && e.shiftKey) || key === "y") {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [undo, redo, previewing, building]);

  // Stable, structural list of condition sources so cards only re-render when it really changes.
  const sourcesKey = JSON.stringify(conditionSources(doc.fields).map((f) => ({ id: f.id, title: f.title, type: f.type, options: f.options })));
  const sources = useMemo(() => JSON.parse(sourcesKey), [sourcesKey]);
  const warnings = useMemo(() => collectWarnings({ fields: doc.fields, settings: doc.settings }), [doc.fields, doc.settings]);
  const scoring = Boolean(doc.settings.scoringEnabled);
  const quiz = Boolean(doc.settings.quiz?.enabled);
  const currency = doc.settings.payments?.currency || "usd";

  // --- Versions ---
  const { versions, loading: versionsLoading, save: saveVersionRow, refresh: refreshVersions } = useVersions(form.id);
  const currentDoc = useMemo(() => ({ fields: payload.schema.fields, settings: payload.settings }), [payload]);
  const buildTarget = useCallback(
    (v) => ({
      fields: canonicalizeFields(v.schema?.fields),
      settings: normalizeSettings({ ...docRef.current.settings, ...(v.settings || {}) }),
    }),
    [],
  );

  const saveVersion = useCallback(
    async (notes) => {
      try {
        await saveVersionRow({ notes: notes || "Manual version save", schema: payload.schema, settings: payload.settings });
        toast.success("Version saved");
        return true;
      } catch (err) {
        console.error("[builder.saveVersion]", err);
        toast.error("Couldn't save the version.");
        return false;
      }
    },
    [saveVersionRow, payload],
  );

  const restoreVersion = useCallback(
    async (v) => {
      try {
        await saveVersionRow({ notes: `Before restore of ${v.label}`, schema: payload.schema, settings: payload.settings });
        const target = buildTarget(v);
        const nextDoc = { ...docRef.current, fields: target.fields, settings: target.settings };
        const nextPayload = serialize(nextDoc);
        await updateForm(form.id, nextPayload);
        const sig = JSON.stringify(nextPayload);
        markSaved(sig);
        set(nextDoc);
        setSelectedId(null);
        broadcastSaved(hashString(sig));
        toast.success(`Restored ${v.label}`, { description: "Your previous state was saved as a new version." });
        return true;
      } catch (err) {
        console.error("[builder.restore]", err);
        toast.error("Couldn't restore that version.");
        return false;
      }
    },
    [saveVersionRow, payload, buildTarget, serialize, form.id, markSaved, set, broadcastSaved],
  );

  const reloadRemote = async () => {
    try {
      const fresh = await getFormById(form.id);
      if (!fresh) throw new Error("Form not found");
      const next = buildDoc(fresh).doc;
      markSaved(JSON.stringify(serialize(next)));
      set(next);
      setStatus(fresh.status);
      setRemoteUpdate(null);
    } catch (err) {
      console.error("[builder.reload]", err);
      toast.error("Couldn't load the latest version.");
    }
  };

  const applyStatus = async (next) => {
    try {
      const updated = await setFormStatus(form.id, next);
      setStatus(updated?.status || next);
      toast.success(next === "Published" ? "Form is live" : "Form unpublished");
      return true;
    } catch (err) {
      console.error("[builder.status]", err);
      toast.error("Couldn't change the form's status.");
      return false;
    }
  };

  // Takes in a form the assistant changed, keeping what was typed meanwhile. Drawn at once, so the next save starts from it.
  const followRow = useCallback(
    (newer, row) => {
      const fresh = newer ?? normalizeForm(row);
      const remote = buildDoc(fresh).doc;
      const saved = getSaved().payload;
      const sig = JSON.stringify(serialize(remote));
      flushSync(() => {
        set((d) => {
          const local = docOfPayload(serialize(d));
          return mergeForm(saved ? docOfPayload(saved) : local, local, remote);
        });
        markSaved(sig);
        setStatus(fresh.status);
      });
      broadcastSaved(hashString(sig));
    },
    [getSaved, serialize, set, markSaved, broadcastSaved],
  );
  const autosave = useMemo(() => ({ flush, hold, getSaved }), [flush, hold, getSaved]);
  const setBuilding = (on) => {
    const url = new URL(window.location.href);
    if (on) url.searchParams.set("ai", "1");
    else url.searchParams.delete("ai");
    setPreviewing(false);
    window.history.replaceState(null, "", url);
  };
  const aiForm = useMemo(
    () => ({ id: form.id, projectId: form.projectId, status, title: doc.title, description: payload.description, fields: payload.schema.fields, settings: payload.settings }),
    [form.id, form.projectId, status, doc.title, payload],
  );

  const history = { versions, loading: versionsLoading, currentDoc, buildTarget, onSave: saveVersion, onRestore: restoreVersion };

  const canvas = {
    doc,
    formId: form.id,
    selectedId,
    sources,
    scoring,
    quiz,
    currency,
    onSettingsChange: updateSettings,
    onSelect: selectField,
    onFieldChange: updateField,
    onDuplicate: duplicate,
    onDelete: remove,
    onToggleIncluded: toggleIncluded,
    onMove: move,
    onInsert: insertField,
  };
  const remoteNotice = remoteUpdate ? (
    <div className="sticky top-3 z-20 mx-4 mt-3 flex items-center gap-3 rounded-lg border border-sky-500/20 bg-sky-500/10 px-3 py-2 text-xs text-sky-700 dark:text-sky-300 backdrop-blur">
      <RefreshCw className="h-3.5 w-3.5 shrink-0" />
      <span className="min-w-0 flex-1">
        Updated by <span className="font-medium">{remoteUpdate.name}</span>.
        {dirty ? " Reloading replaces your unsaved edits." : " Reload to see their changes."}
      </span>
      <Button type="button" size="xs" variant="outline" onClick={reloadRemote}>Reload</Button>
      <Button type="button" variant="ghost" size="icon-xs" aria-label="Dismiss" onClick={() => setRemoteUpdate(null)} className="size-auto text-sky-700/70 dark:text-sky-300/70 hover:bg-transparent hover:text-sky-700 dark:hover:text-sky-300"><X className="size-3.5" /></Button>
    </div>
  ) : null;

  if (wantsAi && aiReady === null) return <LoadingScreen size={72} label="Loading the AI builder" className="min-h-[calc(100dvh-3.5rem)] bg-background" />;
  if (building) {
    return (
      <TooltipProvider delayDuration={250}>
        <div className="relative flex h-full min-h-[calc(100dvh-3.5rem)] flex-col overflow-hidden bg-background text-foreground">
          <BuilderScreen
            form={aiForm}
            slug={form.slug}
            warnings={warnings}
            canPublish={canPublish}
            saveStatus={<SaveStatus status={saveStatus} />}
            autosave={autosave}
            editor={{ form: { ...aiForm, fields: doc.fields }, settings: doc.settings, sources, history, canvas, onChange: updateSettings, onDetails: (patch) => set((d) => ({ ...d, ...patch }), `details:${Object.keys(patch)}`) }}
            onRow={followRow}
            onReveal={(id) => (id ? revealField(id) : setSelectedId(null))}
            onStatusChange={applyStatus}
            onSaveVersion={saveVersion}
            onVersions={refreshVersions}
            onExit={() => setBuilding(false)}
          />
          {remoteNotice ? <div className="pointer-events-none absolute inset-x-0 top-14 z-40 mx-auto max-w-xl [&>*]:pointer-events-auto">{remoteNotice}</div> : null}
        </div>
      </TooltipProvider>
    );
  }

  return (
    <TooltipProvider delayDuration={250}>
      <div className="flex h-full min-h-[calc(100dvh-3.5rem)] flex-col overflow-hidden bg-background text-foreground">
        <div className="flex h-12 shrink-0 items-center gap-2 border-b border-border bg-background px-3 md:px-4">
          <Button type="button" variant="ghost" size="icon-sm" asChild>
            <Link href={backHref} aria-label="Back to forms"><ArrowLeft className="h-4 w-4" /></Link>
          </Button>
          <h1 className="min-w-0 truncate text-sm font-semibold text-foreground">{doc.title || "Untitled form"}</h1>
          <SaveStatus status={saveStatus} />
          <div className="ml-auto flex shrink-0 items-center gap-1">
            {!previewing ? (
              <>
                {warnings.length ? (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button type="button" variant="ghost" size="xs" onClick={() => warnings[0].fieldId && revealField(warnings[0].fieldId)} className="mr-1 h-auto gap-1.5 rounded-md border border-amber-500/20 bg-amber-500/10 px-2 py-1 font-normal text-amber-600 dark:text-amber-400 hover:bg-amber-500/15 hover:text-amber-600 dark:hover:text-amber-400 has-[>svg]:px-2">
                        <AlertTriangle className="size-3.5" />{warnings.length} to check
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent className="max-w-72">
                      {warnings.slice(0, 6).map((w) => <p key={w.id}>• {w.message}</p>)}
                      {warnings.length > 6 ? <p>…and {warnings.length - 6} more</p> : null}
                    </TooltipContent>
                  </Tooltip>
                ) : null}
                <IconAction label="Undo" shortcut="Ctrl+Z" onClick={undo} disabled={!canUndo}><Undo2 className="h-4 w-4" /></IconAction>
                <IconAction label="Redo" shortcut="Ctrl+Shift+Z" onClick={redo} disabled={!canRedo}><Redo2 className="h-4 w-4" /></IconAction>
                <Separator orientation="vertical" className="pointer-events-none mx-1 data-[orientation=vertical]:h-5" />
              </>
            ) : null}
            {aiReady ? (
              <Button type="button" variant="outline" size="sm" onClick={() => setBuilding(true)} className="mr-1 h-8">Build with AI</Button>
            ) : null}
            <BuilderTopbarActions
              slug={form.slug}
              status={status}
              others={others}
              previewing={previewing}
              onTogglePreview={() => setPreviewing((v) => !v)}
              onStatusChange={applyStatus}
              warnings={warnings}
              onReviewWarning={(w) => w.fieldId && revealField(w.fieldId)}
              canPublish={canPublish}
            />
          </div>
        </div>
        <div className="flex min-h-0 flex-1">
          <main className={cn("scrollbar-subtle relative min-w-0 flex-1 overflow-y-auto bg-background", !previewing && "flex flex-col")}>
            {previewing ? (
              <BuilderPreview doc={doc} form={form} onExit={() => setPreviewing(false)} />
            ) : (
              <>
                {remoteNotice}

                <BuilderCanvas {...canvas} />
              </>
            )}
          </main>

          {!previewing ? (
            <BuilderSidebar
              doc={doc}
              form={form}
              selectedId={selectedId}
              sources={sources}
              onInsert={insertField}
              onSelect={revealField}
              onToggleIncluded={toggleIncluded}
              onSettingsChange={updateSettings}
              history={history}
            />
          ) : null}
        </div>
      </div>
    </TooltipProvider>
  );
}

const STATE_CLS = "min-h-[calc(100dvh-3.5rem)] bg-background";

function NotFoundState({ slug, projectId, backHref, onCreated }) {
  const [busy, setBusy] = useState(false);
  const canCreate = useCan("forms.form.edit");
  const create = async () => {
    setBusy(true);
    try {
      const created = await createForm({ title: titleFromSlug(slug) || "Untitled form", slug, projectId });
      toast.success("Form created");
      onCreated(created);
    } catch (err) {
      console.error("[builder.create]", err);
      toast.error("Couldn't create the form.");
      setBusy(false);
    }
  };
  return (
    <EmptyState
      icon={FileQuestion}
      className={STATE_CLS}
      title="Form not found"
      description={<>There&apos;s no form at <code className="rounded bg-surface-card px-1 font-mono text-xs normal-case">/forms/{slug}</code>. It may have been deleted, or the link is wrong.</>}
      action={
        <div className="flex flex-wrap justify-center gap-2">
          <Button type="button" variant="ghost" asChild>
            <Link href={backHref}><ArrowLeft className="h-4 w-4" />Back to forms</Link>
          </Button>
          <Button type="button" onClick={create} disabled={busy || !canCreate || !projectId}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FilePlus2 className="h-4 w-4" />}Create this form
          </Button>
        </div>
      }
    />
  );
}

// Loads the form by slug, then mounts the editor (or a not-found / error state).
export function FormBuilder({ formId, projectId = null, backHref = withPrefix("/forms?view=Forms"), onLoaded }) {
  const router = useRouter();
  const [state, setState] = useState({ slug: formId, status: "loading", form: null });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    getFormBySlug(formId)
      .then((form) => active && setState({ slug: formId, status: form ? "ready" : "missing", form }))
      .catch((err) => {
        console.error("[builder.load]", err);
        if (active) setState({ slug: formId, status: "error", form: null });
      });
    return () => {
      active = false;
    };
  }, [formId, attempt]);

  const loaded = state.form;
  useEffect(() => {
    if (loaded) onLoaded?.(loaded);
  }, [loaded, onLoaded]);

  const current = state.slug === formId ? state : { status: "loading" };

  if (current.status === "error") {
    return (
      <EmptyState
        icon={AlertTriangle}
        className={STATE_CLS}
        title="Couldn't load this form"
        description="Refresh the page or try again shortly."
        action={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setState({ slug: formId, status: "loading", form: null });
              setAttempt((n) => n + 1);
            }}
          >
            Retry
          </Button>
        }
      />
    );
  }

  if (current.status === "missing") {
    return (
      <NotFoundState
        slug={formId}
        projectId={projectId}
        backHref={backHref}
        onCreated={(created) => {
          if (created.slug !== formId) router.replace(withPrefix(`/forms/${created.slug}`));
          else setState({ slug: formId, status: "ready", form: created });
        }}
      />
    );
  }

  if (current.status !== "ready") {
    return <LoadingScreen size={88} label="Loading form" className={STATE_CLS} />;
  }

  return <FormBuilderEditor key={current.form.id} form={current.form} backHref={backHref} />;
}
