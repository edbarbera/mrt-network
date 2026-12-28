"use client";
import { useEffect, useRef } from "react";
import { set, type AppState } from "@/state/store";
import { Icon } from "./icons";
import { engineRef } from "./MapStage";

/** Opening adds a step to the history, so the phone's back button closes the overlay instead of leaving the page. */
export const openOverlay = (over: NonNullable<AppState["over"]>) => { history.pushState(null, "", location.href); set({ over }); };

/** Something that covers the whole app for a while, under a strip with a title and a way out. */
export function Overlay({ title, by, children }: { title: string; by?: React.ReactNode; children: React.ReactNode }) {
  const box = useRef<HTMLDialogElement>(null), from = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const map = engineRef.current;
    from.current ??= document.activeElement as HTMLElement | null;
    box.current?.showModal();
    // The big map stops drawing underneath, and stops playing notes.
    if (map) map.paused = true;
    const back = () => set({ over: undefined });
    addEventListener("popstate", back);
    return () => { removeEventListener("popstate", back); if (map) map.paused = false; from.current?.focus(); };
  }, []);
  return (
    <dialog ref={box} className="overlay" aria-labelledby="overlay-title" onCancel={(e) => { e.preventDefault(); history.back(); }} onClose={() => history.back()}>
      <header>
        <p className="small"><b id="overlay-title">{title}</b>{by && <><br />{by}</>}</p>
        <button className="btn sm" onClick={() => history.back()}><Icon.close />Close</button>
      </header>
      {children}
    </dialog>
  );
}
