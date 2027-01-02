"use client";

import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { LogoLoading } from "@geiger/ui/logo-loading";
import { listenTo, postTo } from "@/lib/ai_builder/frame";
import { cn } from "@/lib/utils";
import { withPrefix } from "@/lib/workspace/base-path";
import { useFitZoom } from "./use-fit-zoom";

// Pictures of several screens are taken one after the other.
const ANSWER_MS = { show: 2500, look: 8000, shoot: 45000, picture: 12000 };
// A narrower room than this is a phone or a small window, where the form takes all of it.
const SMALL_PX = 640;
const WIDTHS = { computer: 1280, phone: 390 };

// How wide the form is drawn: as wide as the room for a computer, and phone sized for a phone.
export function pageWidth(device, room) {
  if (device === "computer") return Math.max(WIDTHS[device], room);
  return room && room < SMALL_PX ? room : WIDTHS[device];
}

const TURN = { duration: 280, easing: "cubic-bezier(0.22, 1, 0.36, 1)" };

// Turning to the phone or the computer: the edges glide to their new place while the other layout fades in. The form itself takes its new width at once, so it is laid out only once.
function useTurn(sheet, frame, device, drawn) {
  const last = useRef({ device, drawn });
  useLayoutEffect(() => {
    const before = last.current;
    last.current = { device, drawn };
    if (before.device === device || !before.drawn || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    sheet.current?.animate([{ width: `${before.drawn}px` }, { width: `${drawn}px` }], TURN);
    frame.current?.animate([{ opacity: 0 }, { opacity: 0, offset: 0.2 }, { opacity: 1 }], TURN);
  }, [sheet, frame, device, drawn]);
}

// The form as people fill it in, in a frame that follows every change. `ref.show(part)` turns to a part and says whether it's there, `ref.look(part, phone)` gives back its measurements, and `ref.shoot(parts, phone)` pictures of them; all are null when the form itself is out of view. While `picking`, a click hands the part under it to `onPick`, with its picture still on the way.
export function PreviewPane({ ref, form, device, onEdit, picking, onPick, onUnpick }) {
  const frame = useRef(null);
  const waiting = useRef(new Map());
  const [ready, setReady] = useState(false);
  const { attach, available } = useFitZoom(WIDTHS[device], 0);
  const width = pageWidth(device, available);
  const fit = available ? Math.min(1, available / width) : 1;
  const whole = !available || width * fit >= available - 1;
  const sheet = useRef(null);
  useTurn(sheet, frame, device, available ? width * fit : 0);

  useEffect(() => listenTo(() => frame.current?.contentWindow, (message) => {
    if (message.type === "ready") setReady(true);
    if (message.type === "edit") onEdit(message.part);
    if (message.type === "shown") waiting.current.get(message.request)?.(message.found);
    if (message.type === "looked") waiting.current.get(message.request)?.(message.report);
    if (message.type === "shot") waiting.current.get(message.request)?.(message.taken);
    if (message.type === "pictured") waiting.current.get(message.request)?.(message.picture);
    if (message.type === "unpick") onUnpick();
    if (message.type === "picked") {
      const picture = new Promise((resolve) => {
        waiting.current.set(message.request, resolve);
        setTimeout(() => resolve(null), ANSWER_MS.picture);
      });
      onPick({ report: message.report, picture: picture.finally(() => waiting.current.delete(message.request)) });
    }
  }), [onEdit, onPick, onUnpick]);

  useEffect(() => {
    if (ready) postTo(frame.current?.contentWindow, { type: "pick", on: picking });
  }, [ready, picking]);

  useEffect(() => {
    if (ready) postTo(frame.current?.contentWindow, { type: "form", form });
  }, [ready, form]);

  useImperativeHandle(ref, () => {
    const ask = (type, body) => new Promise((resolve) => {
      if (!frame.current?.offsetParent) {
        resolve(null);
        return;
      }
      const request = crypto.randomUUID();
      const settle = (found) => {
        waiting.current.delete(request);
        resolve(found);
      };
      waiting.current.set(request, settle);
      setTimeout(() => settle(type === "show" ? false : null), ANSWER_MS[type]);
      postTo(frame.current?.contentWindow, { type, request, ...body });
    });
    return { show: (part) => ask("show", { part }), look: (part, phone) => ask("look", { part, phone }), shoot: (wanted, phone) => ask("shoot", { wanted, phone }), restart: () => postTo(frame.current?.contentWindow, { type: "restart" }) };
  }, []);

  return (
    <div className="min-h-0 flex-1 bg-surface-strong">
      <div ref={attach} className="relative flex h-full justify-center overflow-hidden">
        <div ref={sheet} className={cn("h-full shrink-0 overflow-hidden bg-background", !whole && "border-x border-border")} style={{ width: width * fit }}>
          <iframe ref={frame} title="Form preview" src={withPrefix("/preview")}
            className={cn("block border-0 group-data-dragging/builder:pointer-events-none", !ready && "pointer-events-none")}
            style={{ width, height: `${100 / fit}%`, transform: fit === 1 ? undefined : `scale(${fit})`, transformOrigin: "top left" }} />
        </div>
        {ready ? null : <div className="absolute inset-0 flex items-center justify-center"><LogoLoading size={48} aria-label="Loading preview" /></div>}
      </div>
    </div>
  );
}
