"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { PublishDialog, publicFormUrl } from "@/components/forms/publish-dialog";
import { SegmentedTabs } from "@geiger/ui/segmented-tabs";
import { useSidebar } from "@geiger/ui/sidebar";
import { titleOf } from "@/lib/ai_builder/chat_list";
import { describeLook } from "@/lib/ai_builder/look";
import { describePick } from "@/lib/ai_builder/pick";
import { editorFor, findScreen, partOfChange } from "@/lib/ai_builder/sections";
import { describePictures } from "@/lib/ai_builder/shoot";
import { changesAfter, chatText } from "@/lib/ai_builder/turns";
import { getFormById } from "@/lib/supabase/forms";
import { cn } from "@/lib/utils";
import { withPrefix } from "@/lib/workspace/base-path";
import { Chat } from "./chat";
import { ChatHeader } from "./chat-header";
import { ChatList } from "./chat-list";
import { PickHeader, PreviewHeader } from "./preview-header";
import { PreviewPane } from "./preview-pane";
import { copyText } from "./reply-actions";
import { SectionWindow } from "./section-window";
import { useBuilder } from "./use-builder";
import { useDialogOpen } from "./use-dialog-open";
import { VersionDialog } from "./version-dialog";

const WIDTH = { min: 340, max: 560, start: 400, step: 24 };
const ONLY_PHONE = { content: "They are on a phone, so only the phone layout can be looked at." };
const OUT_OF_VIEW = { content: "The form isn't on their screen right now, so it can't be looked at. Go by the settings instead, and don't say how it looks." };
const NOT_ON_FORM = "The form has no such part right now, so nothing was shown.";
const panes = (waiting) => [
  { value: "chat", label: waiting ? <>Chat<span className="size-1.5 rounded-full bg-primary" /><span className="sr-only">, waiting for you</span></> : "Chat" },
  { value: "form", label: "Form" },
];

// Gives the builder the whole width while it's open, and puts the app's sidebar back after.
function useFullWidth() {
  const { open, setOpen } = useSidebar();
  const first = useRef({ open, setOpen });
  useEffect(() => {
    const { open: wasOpen, setOpen: change } = first.current;
    if (!wasOpen) return undefined;
    change(false);
    return () => change(true);
  }, []);
}

// Moving it sets the width on the chat itself and React hears about it at the end, so the chat and the preview aren't drawn again on every move.
function Divider({ width, chat, onChange, onDragging }) {
  const from = useRef(null);
  const clamp = (value) => Math.min(WIDTH.max, Math.max(WIDTH.min, value));
  const end = () => {
    if (!from.current) return;
    onChange(from.current.now);
    from.current = null;
    onDragging(false);
  };
  return (
    <div role="separator" aria-orientation="vertical" aria-label="Resize the chat" aria-valuenow={width} aria-valuemin={WIDTH.min} aria-valuemax={WIDTH.max} tabIndex={0}
      className="relative hidden w-px shrink-0 cursor-col-resize touch-none bg-border outline-none transition-colors after:absolute after:inset-y-0 after:-left-1.5 after:w-3 after:content-[''] hover:bg-border-strong focus-visible:bg-ring lg:block"
      onPointerDown={(e) => {
        from.current = { x: e.clientX, width, now: width };
        e.currentTarget.setPointerCapture(e.pointerId);
        onDragging(true);
      }}
      onPointerMove={(e) => {
        if (!from.current) return;
        from.current.now = clamp(from.current.width + e.clientX - from.current.x);
        chat.current.style.setProperty("--chat-width", `${from.current.now}px`);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={(e) => {
        const change = { ArrowLeft: -WIDTH.step, ArrowRight: WIDTH.step }[e.key];
        if (!change) return;
        e.preventDefault();
        onChange(clamp(width + change));
      }} />
  );
}

// Talk on the left, the form on the right. `form` is the editor's own copy as it is saved, and `editor` has what its sections need, so both always agree.
export function BuilderScreen({ form, slug, warnings, canPublish, saveStatus, autosave, editor, onRow, onReveal, onStatusChange, onSaveVersion, onVersions, onExit }) {
  useFullWidth();
  const { isMobile } = useSidebar();
  const [device, setDevice] = useState("computer");
  const [pane, setPane] = useState("chat");
  const [width, setWidth] = useState(WIDTH.start);
  const [shown, setShown] = useState(null);
  const preview = useRef(null);
  const screen = useRef(null);
  // The preview lets go of the pointer while something is dragged over it.
  const setDragging = useCallback((on) => screen.current?.toggleAttribute("data-dragging", on), []);
  const page = useRef(null);
  const opener = useRef(null);
  const chat = useRef(null);
  const composer = useRef(null);
  // Choosing a part of the form for the next message: "" when not, "on", or "adding" while its picture is taken.
  const [picking, setPicking] = useState("");
  const dialogOpen = useDialogOpen();

  const open = (section, byPerson, fieldId) => {
    if (byPerson && !shown) opener.current = document.activeElement;
    setShown({ section, byPerson });
    setPicking("");
    if (section === "questions") onReveal(fieldId ?? null);
    // Someone typing on a phone isn't pulled away from it.
    if (byPerson || !chat.current?.contains(document.activeElement)) setPane("form");
  };
  const openSection = (section, fieldId) => {
    if (findScreen(section)?.where !== "workspace") return open(section, true, fieldId);
    return window.open(withPrefix(`/project/${form.projectId}/forms?form=${form.id}&section=${section}`), "_blank", "noopener,noreferrer");
  };
  const closeSection = () => {
    (opener.current?.isConnected ? opener.current : page.current)?.focus({ preventScroll: true });
    opener.current = null;
    setShown(null);
  };

  const startPicking = () => {
    setShown(null);
    setPane("form");
    setPicking("on");
  };
  const stopPicking = useCallback(() => setPicking(""), []);
  const { fields } = form;
  const onPick = useCallback(async ({ report, picture }) => {
    // Where chat and form take turns on screen, the form stays until its picture is taken.
    const hidden = !chat.current?.offsetParent;
    setPicking(hidden ? "adding" : "");
    if (hidden) await picture;
    flushSync(() => {
      if (hidden) setPicking("");
      setPane("chat");
    });
    composer.current?.pick(describePick(report, fields), picture);
  }, [fields]);
  useEffect(() => {
    if (picking !== "on") return undefined;
    // Before the message box hears it, where Esc stops the reply.
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setPicking("");
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [picking]);

  const shownDevice = isMobile ? "phone" : device;
  // Turns the preview to the layout the assistant wants to look at, and says whether that is the phone one.
  const turnTo = (wanted) => {
    const phone = (wanted ?? shownDevice) === "phone";
    if (!isMobile) setDevice(phone ? "phone" : "computer");
    return phone;
  };
  const hooks = {
    settle: autosave.flush,
    // On a phone everyone sees the phone layout, so there it says nothing about what they mean.
    seeing: () => (shownDevice === "phone" && !isMobile ? "They are looking at the phone layout in the preview." : undefined),
    mark: () => autosave.getSaved().count,
    onVersion: onVersions,
    onRow: async (row, mark) => {
      // Asked for before the last save by hand, it can be older than what is stored.
      const newer = mark !== autosave.getSaved().count ? await getFormById(row.id).catch(() => null) : null;
      onRow(newer, row);
    },
    openScreen: async (section) => {
      const found = findScreen(section);
      if (!found) return { content: "There is no section with that name.", is_error: true };
      if (section !== shown?.section && shown && dialogOpen) {
        return { content: `They are still busy in ${findScreen(shown.section).label}, so ${found.label} wasn't opened. Tell them they can open it from Edit when they're done.`, is_error: true };
      }
      open(section, false);
      return { content: found.where === "workspace" ? `A button that opens ${found.label} in a new tab is in front of them.` : `${found.label} is open for them. They can edit it there while you talk.` };
    },
    lookAtPage: async ({ screen: wanted, part = "top" }) => {
      if (wanted === "computer" && isMobile) return ONLY_PHONE;
      const report = await preview.current?.look(part, turnTo(wanted));
      return report ? { content: describeLook(report) } : OUT_OF_VIEW;
    },
    takePictures: async ({ screen: wanted, parts }) => {
      if (wanted === "computer" && isMobile) return ONLY_PHONE;
      const phone = turnTo(wanted);
      const taken = await preview.current?.shoot(parts, phone);
      return taken ? describePictures(taken, phone ? "phone" : "computer") : OUT_OF_VIEW;
    },
    showSection: async (part) => {
      const found = (await preview.current?.show(part)) ?? null;
      return { content: found ? "It's in view in the preview." : found === null ? "The form isn't on their screen right now, so nothing was shown. They can switch to Form to see it." : NOT_ON_FORM };
    },
  };
  const { chats, list, runner, state } = useBuilder(form.id, hooks, autosave.hold);
  const { organizationId } = state;
  // The list of chats in place of the open one: false, true, or `{ rename }` with the chat to rename.
  const [browsing, setBrowsing] = useState(false);
  const elsewhere = Object.entries(list.open).some(([id, item]) => id !== state.sessionId && item.status === "waiting");

  const byHand = (change) => (...args) => {
    chats.note(`The person edited ${findScreen(shown?.section)?.label || "the form"} by hand.`);
    return change(...args);
  };

  const takeBack = async (run, quiet) => {
    try {
      const outcome = await run();
      if (!outcome) return;
      for (const item of outcome.skipped || []) toast.error(`${item.title || "A change"} wasn't undone. ${item.reason}`);
      if (outcome.undone.length && !quiet) toast.success(outcome.skipped?.length ? "The rest was undone." : "Changes undone.");
    } catch (error) {
      toast.error(error.message);
    }
  };

  const undo = (turnId, changeId) => takeBack(() => runner.undo(turnId, changeId));
  const rerun = () => takeBack(() => runner.rerun(), true);

  const rate = (turnId, rating) => runner.rate(turnId, rating).catch((error) => toast.error(error.message));
  const newChat = (modelId) => {
    chats.start({ modelId });
    setBrowsing(false);
  };
  // Up to one reply, or all of it.
  const duplicate = async (position) => {
    try {
      await chats.copy(state.sessionId, { title: `${titleOf(state)} (copy)`, position });
    } catch (error) {
      toast.error(error.message);
    }
  };
  const copyChat = async () => {
    if (await copyText(chatText(state.turns))) toast.success("Chat copied.");
  };

  // Credits are bought in another tab, so look again when the person comes back.
  const waitingForCredits = state.problem?.code === "no_credits" || state.credits?.left < 1;
  useEffect(() => {
    if (!waitingForCredits) return undefined;
    const check = () => document.visibilityState === "visible" && runner.refresh();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, [runner, waitingForCredits]);

  const [publishing, setPublishing] = useState(false);
  // What goes live is what is on screen, so that is saved first.
  const publish = async () => {
    await autosave.flush();
    setPublishing(true);
  };
  const changeStatus = async (next) => {
    await autosave.flush();
    if (await onStatusChange(next)) chats.note(next === "Published" ? "The person published the form, so it is live now." : "The person unpublished the form, so it is a draft again.");
  };

  // What a version is being named for: { description, turnId } for one reply, { description } for the form as it is on screen.
  const [keeping, setKeeping] = useState(null);
  const keepNow = () => setKeeping({ description: "Keeps the form as it is now, so you can go back to it. The form itself stays as it is." });
  const keepReply = ({ turnId }) => {
    const later = changesAfter(state.turns, turnId).length;
    const without = later ? ` It leaves out ${later === 1 ? "the change" : `the ${later} changes`} this chat made after that.` : "";
    setKeeping({ turnId, description: `Keeps the form as it was after this reply.${without} The form itself stays as it is.` });
  };
  const keepVersion = async (at) => {
    try {
      const saved = await runner.keepVersion(at);
      onVersions();
      toast.success(`Kept as Version ${saved.number}.`, saved.skipped.length ? { description: `Changed again since, so it's in there as it is now: ${saved.skipped.join(", ")}.` } : undefined);
      return saved;
    } catch (error) {
      toast.error(error.message);
      return null;
    }
  };
  const keep = async (name) => (keeping.turnId ? Boolean(await keepVersion({ turnId: keeping.turnId, name })) : onSaveVersion(name));

  const showChange = async (change) => {
    // On a phone the form has to be on screen before it can turn.
    flushSync(() => setPane("form"));
    const part = partOfChange(change, fields);
    if (!part || !(await preview.current?.show(part))) openSection(change.section);
  };
  const editPart = (part) => {
    const section = editorFor(part);
    openSection(section, section === "questions" ? part : undefined);
  };

  return (
    <div ref={screen} className="group/builder absolute inset-0 flex min-h-0 flex-col overflow-hidden bg-background">
      <div className="border-b border-border px-3 py-2 lg:hidden">
        <SegmentedTabs tabs={panes(pane === "form" && Boolean(state.question || state.problem || elsewhere))} value={pane} onChange={(next) => {
          setPane(next);
          setPicking("");
        }} fullWidth />
      </div>
      <div className="flex min-h-0 flex-1">
        <section ref={chat} aria-label="Chat" style={{ "--chat-width": `${width}px` }} className={cn("min-h-0 w-full min-w-0 flex-col lg:flex lg:w-(--chat-width) lg:shrink-0", pane === "chat" ? "flex" : "hidden")}>
          <ChatHeader state={state} keepsChats={list.keepsChats} browsing={Boolean(browsing)} elsewhere={elsewhere} onBack={onExit} onBrowse={(next) => {
            setBrowsing(next);
            setPicking("");
          }} onNew={newChat}
            onRename={() => setBrowsing({ rename: state.sessionId })} onCopyText={copyChat} onDuplicate={() => duplicate()} onVersions={() => openSection("versions")} onEffort={runner?.setEffort} />
          {browsing ? <ChatList chats={chats} list={list} currentId={state.sessionId} renameFirst={browsing.rename} onClose={() => setBrowsing(false)} /> : (
            <Chat key={list.shown} composer={composer} picking={picking === "on"} onSelect={picking ? stopPicking : startPicking} state={state} runner={runner} form={form} organizationId={organizationId} onShow={showChange} onEdit={openSection} onUndo={undo} onPublish={canPublish ? publish : undefined} onRate={rate}
              onBranch={list.keepsChats ? (turn) => duplicate(turn.position) : undefined} onRerun={rerun} onKeep={(at) => (at.partId ? keepVersion(at) : keepReply(at))} onRestart={() => chats.start({ items: runner.takeUnsent() })} />
          )}
        </section>
        <Divider width={width} chat={chat} onChange={setWidth} onDragging={setDragging} />
        <section ref={page} tabIndex={-1} aria-label="Form preview" className={cn("outline-none min-h-0 min-w-0 flex-1 flex-col lg:flex", pane === "form" ? "flex" : "hidden")}>
          {picking ? <PickHeader device={shownDevice} onDevice={setDevice} adding={picking === "adding"} onCancel={stopPicking} /> : (
            <PreviewHeader form={form} saveStatus={saveStatus} device={shownDevice} canPublish={canPublish} onBack={onExit} onDevice={setDevice} onEdit={openSection} onKeep={keepNow} onPublish={publish}
              onRestart={() => preview.current?.restart()} onViewLive={() => window.open(publicFormUrl(slug), "_blank", "noopener,noreferrer")} />
          )}
          <div className="relative flex min-h-0 flex-1 flex-col">
            <PreviewPane ref={preview} form={form} device={shownDevice} onEdit={editPart} picking={picking === "on"} onPick={onPick} onUnpick={stopPicking} />
            {shown ? (
              <SectionWindow section={shown.section} byPerson={shown.byPerson} {...editor} onChange={byHand(editor.onChange)} onDetails={byHand(editor.onDetails)}
                onDragging={setDragging} onNavigate={openSection} onClose={closeSection} />
            ) : null}
          </div>
        </section>
      </div>
      <PublishDialog open={publishing} onOpenChange={setPublishing} slug={slug} status={form.status} onChange={changeStatus} warnings={warnings} canPublish={canPublish}
        onReviewWarning={(warning) => {
          setPublishing(false);
          openSection("questions", warning.fieldId);
        }} />
      <VersionDialog open={Boolean(keeping)} description={keeping?.description} onSubmit={keep} onClose={() => setKeeping(null)} />
    </div>
  );
}
