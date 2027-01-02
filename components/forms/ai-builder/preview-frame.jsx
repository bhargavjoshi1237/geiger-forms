"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@geiger/ui/button";
import { listenTo, postTo } from "@/lib/ai_builder/frame";
import { findPart, isStage, measurePart, partName } from "@/lib/ai_builder/look";
import { componentAt, measurePick, sectionAt } from "@/lib/ai_builder/pick";
import { takePicture, takePictures } from "@/lib/ai_builder/shoot";
import { cn } from "@/lib/utils";
import { FormPreview } from "./form-preview";

const FLASH_MS = 1600;
// A change that comes with "show me" needs a moment to be drawn first.
const FIND_TRIES = 8;
const FIND_MS = 100;
// A screen that just changed, or changed size, fades in before it can be measured.
const SETTLE_MS = 400;
const BUTTON_PX = 24;
const MARKER_BUTTON = "pointer-events-auto bg-background text-foreground shadow-sm";

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const boxOf = (el) => {
  const { top, left, width, height } = el.getBoundingClientRect();
  return { top, left, width, height };
};

// Outlines the part under the pointer, without getting in the way of the form itself. Its button stays in view while the top of a long part is scrolled away.
function PartMarker({ mark, children }) {
  if (!mark) return null;
  const { top, left, width, height } = mark.box;
  const down = Math.max(8, Math.min(14 - top, height - BUTTON_PX));
  return (
    <div className="pointer-events-none fixed z-40 rounded-lg ring-1 ring-ring" style={{ top: top - 6, left: left - 6, width: width + 12, height: height + 12 }}>
      {children ? <div className="absolute right-2" style={{ top: down }}>{children}</div> : null}
    </div>
  );
}

// Lies over the whole form while the person chooses a part of it, so nothing on it reacts. The wheel still scrolls it.
function Picker({ onPick }) {
  const [over, setOver] = useState(null);
  const at = useRef(null);
  const cover = useRef(null);

  // An open window closes at a press outside it, and it may be what they want to point at.
  useEffect(() => {
    const el = cover.current;
    const keep = (e) => e.stopPropagation();
    el.addEventListener("pointerdown", keep);
    return () => el.removeEventListener("pointerdown", keep);
  }, []);

  const find = ({ x, y, whole }) => {
    const target = document.elementsFromPoint(x, y).find((el) => !el.closest("[data-picker]"));
    const section = sectionAt(target);
    const el = whole ? section : componentAt(target, section);
    return el ? { el, section } : null;
  };
  const follow = (e) => {
    at.current = { x: e.clientX, y: e.clientY, whole: Boolean(e.target.closest("[data-whole]")) };
    const found = find(at.current);
    setOver(found && { ...found, box: boxOf(found.el), around: found.section && boxOf(found.section) });
  };
  useEffect(() => {
    const again = () => at.current && setOver((prev) => {
      if (!prev?.el.isConnected) return null;
      return { ...prev, box: boxOf(prev.el), around: prev.section && boxOf(prev.section) };
    });
    window.addEventListener("scroll", again, { passive: true });
    window.addEventListener("resize", again);
    return () => {
      window.removeEventListener("scroll", again);
      window.removeEventListener("resize", again);
    };
  }, []);

  const pick = (e) => {
    const found = find({ x: e.clientX, y: e.clientY, whole: Boolean(e.target.closest("[data-whole]")) });
    if (found) onPick(found.el, found.section);
  };
  const { box } = over ?? {};
  return (
    <div ref={cover} data-picker className="pointer-events-auto fixed inset-0 z-[2147483647] cursor-crosshair" onPointerMove={follow} onPointerLeave={() => setOver(null)} onClick={pick}>
      {over?.section ? (
        <PartMarker mark={{ box: over.around }}>
          <Button size="xs" variant="outline" data-whole className={cn(MARKER_BUTTON, "cursor-pointer")}>{isStage(partName(over.section)) ? "Whole Screen" : "All of It"}</Button>
        </PartMarker>
      ) : null}
      {box ? <div className="pointer-events-none fixed rounded-md ring-2 ring-foreground ring-offset-2 ring-offset-background" style={{ top: box.top - 2, left: box.left - 2, width: box.width + 4, height: box.height + 4 }} /> : null}
    </div>
  );
}

// The form's screens move focus to themselves, which would take it from the message box in the window around this one.
function useKeepFocusOut() {
  useLayoutEffect(() => {
    const { focus } = HTMLElement.prototype;
    HTMLElement.prototype.focus = function focusHere(...args) {
      if (document.hasFocus()) focus.apply(this, args);
    };
    return () => {
      HTMLElement.prototype.focus = focus;
    };
  }, []);
}

// Runs inside the preview's own window: draws the form the builder sends and reports which part to edit.
export function PreviewFrame() {
  const [form, setForm] = useState(null);
  const [mark, setMark] = useState(null);
  const [picking, setPicking] = useState(false);
  const preview = useRef(null);
  useKeepFocusOut();

  // Looks and pictures turn the form to other screens, so they go one after the other.
  const line = useRef(Promise.resolve());
  const queue = useCallback((run) => {
    line.current = line.current.then(run).catch((error) => console.error("[preview]", error));
    return line.current;
  }, []);
  const draw = useCallback(async (run) => run((await import("modern-screenshot")).domToSvg), []);

  useEffect(() => {
    let timer;
    const turnTo = async (part) => {
      let found = false;
      for (let i = 0; !found && i < FIND_TRIES; i += 1) {
        if (i) await wait(FIND_MS);
        found = Boolean(preview.current?.goTo(part) && findPart(document, part));
      }
      return found;
    };
    const show = async ({ request, part }) => {
      const found = await turnTo(part);
      postTo(window.parent, { type: "shown", request, found });
      if (!found) return;
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const whole = part === "top" || isStage(part);
      const el = findPart(document, part);
      if (whole) window.scrollTo({ top: 0, behavior: calm ? "auto" : "smooth" });
      else el.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" });
      clearTimeout(timer);
      if (!whole) timer = setTimeout(() => setMark({ el, box: boxOf(el), flash: true }), calm ? 0 : 450);
    };
    const sized = async (phone) => {
      const fits = () => window.matchMedia("(max-width: 767px)").matches === phone;
      for (let i = 0; !fits() && i < FIND_TRIES; i += 1) await wait(FIND_MS);
      await wait(SETTLE_MS);
      return fits();
    };
    // Turns back to what the person had in front of them, unless they moved on meanwhile.
    const visit = async (run) => {
      const before = preview.current?.place();
      const top = window.scrollY;
      let last = before;
      const goTo = async (part) => {
        const found = await turnTo(part);
        last = preview.current?.place();
        await wait(SETTLE_MS);
        return found;
      };
      try {
        return await run(goTo);
      } finally {
        if (before && last !== before && preview.current?.place() === last) {
          preview.current.back(before);
          window.scrollTo({ top, behavior: "instant" });
        }
      }
    };
    const look = ({ request, part, phone }) => queue(async () => {
      const report = (await sized(phone)) ? await visit(async (goTo) => {
        await goTo(part);
        return measurePart(document, part);
      }) : null;
      postTo(window.parent, { type: "looked", request, report });
    });
    const shoot = ({ request, wanted, phone }) => queue(async () => {
      setMark(null);
      const taken = (await sized(phone)) ? await visit((goTo) => draw((copy) => takePictures(document, wanted, copy, goTo))).catch((error) => console.error("[preview.shoot]", error)) : null;
      postTo(window.parent, { type: "shot", request, taken: taken || null });
    });
    const stop = listenTo(() => window.parent, (message) => {
      if (message.type === "form") setForm(message.form);
      if (message.type === "show") show(message);
      if (message.type === "look") look(message);
      if (message.type === "shoot") shoot(message);
      if (message.type === "restart") preview.current?.restart();
      if (message.type === "pick") {
        if (message.on) setMark(null);
        setPicking(message.on);
      }
    });
    postTo(window.parent, { type: "ready" });
    return () => {
      stop();
      clearTimeout(timer);
    };
  }, [draw, queue]);

  useEffect(() => {
    if (!picking) return undefined;
    const onKey = (e) => e.key === "Escape" && postTo(window.parent, { type: "unpick" });
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picking]);

  // The words go at once, and the picture follows when it's ready.
  const onPick = async (el, section) => {
    const request = crypto.randomUUID();
    setPicking(false);
    postTo(window.parent, { type: "picked", request, report: measurePick(document, el, section) });
    setMark({ el, box: boxOf(el), flash: true });
    postTo(window.parent, { type: "pictured", request, picture: (await queue(() => draw((copy) => takePicture(document, el, copy)))) ?? null });
  };

  useEffect(() => {
    if (!mark?.flash) return undefined;
    const timer = setTimeout(() => setMark(null), FLASH_MS);
    return () => clearTimeout(timer);
  }, [mark]);

  useEffect(() => {
    const follow = () => setMark((prev) => (prev?.el.isConnected ? { ...prev, box: boxOf(prev.el) } : null));
    window.addEventListener("scroll", follow, { passive: true });
    window.addEventListener("resize", follow);
    return () => {
      window.removeEventListener("scroll", follow);
      window.removeEventListener("resize", follow);
    };
  }, []);

  const onHover = (e) => {
    if (e.pointerType !== "mouse" || e.target.closest?.("[data-edit-part]")) return;
    const found = sectionAt(e.target);
    // An outline around everything between two questions would only get in the way.
    const el = partName(found)?.startsWith("page ") ? null : found;
    setMark((prev) => (prev?.el === el && !prev?.flash ? prev : el ? { el, box: boxOf(el) } : null));
  };

  // A link to another page would replace the preview, so only links within it and new tabs work.
  const onClick = (e) => {
    const link = e.target.closest?.("a[href]");
    if (link && link.target !== "_blank" && !link.getAttribute("href").startsWith("#")) e.preventDefault();
    // What was marked may be gone with the next screen.
    if (!e.target.closest?.("[data-edit-part]")) setMark(null);
  };

  // A file dropped here would open in place of the form.
  useEffect(() => {
    const refuse = (e) => e.preventDefault();
    window.addEventListener("dragover", refuse);
    window.addEventListener("drop", refuse);
    return () => {
      window.removeEventListener("dragover", refuse);
      window.removeEventListener("drop", refuse);
    };
  }, []);

  if (!form) return <div className="min-h-screen bg-background" />;

  return (
    <div onPointerOver={onHover} onPointerLeave={() => setMark(null)} onClickCapture={onClick}>
      <FormPreview key={form.id} ref={preview} form={form} />
      <PartMarker mark={mark}>
        {mark && !mark.flash ? <Button size="xs" variant="outline" data-edit-part className={MARKER_BUTTON} onClick={() => postTo(window.parent, { type: "edit", part: partName(mark.el) })}>Edit</Button> : null}
      </PartMarker>
      {picking ? <Picker onPick={onPick} /> : null}
    </div>
  );
}
