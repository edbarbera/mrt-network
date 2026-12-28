"use client";
import { useEffect, useRef, useState } from "react";
import { useCity } from "@/state/city";
import { set, useApp } from "@/state/store";
import { Icon } from "./icons";
import { engineRef } from "./MapStage";

/** Opening adds a step to the history, so the phone's back button closes the model instead of leaving the page. */
export function ModelButton({ station = "", style, children }: { station?: string; style?: React.CSSProperties; children: React.ReactNode }) {
  return <button className="btn" style={style} onClick={() => { history.pushState(null, "", location.href); set({ model: station }); }}>{children}</button>;
}

/** Another author's 3D model, framed from their own site. Nothing is fetched from it until it is opened. */
export function Model() {
  const { meta } = useCity(), at = useApp((s) => s.model);
  if (at === undefined || !meta.model) return null;
  return <Open model={meta.model} at={at} />;
}

function Open({ model, at }: { model: NonNullable<ReturnType<typeof useCity>["meta"]["model"]>; at: string }) {
  const { network } = useCity(), box = useRef<HTMLDialogElement>(null), from = useRef<HTMLElement | null>(null), [offline] = useState(() => !navigator.onLine);
  const src = at ? `${model.url}/?station=${encodeURIComponent(at)}` : model.url, name = network?.station.get(at)?.name;
  useEffect(() => {
    const map = engineRef.current;
    from.current ??= document.activeElement as HTMLElement | null;
    box.current?.showModal();
    // Two maps drawing at once is too much for a phone, and the hidden one would go on playing notes.
    if (map) map.paused = true;
    const back = () => set({ model: undefined });
    addEventListener("popstate", back);
    return () => { removeEventListener("popstate", back); if (map) map.paused = false; from.current?.focus(); };
  }, []);
  return (
    <dialog ref={box} className="model" aria-labelledby="model-title" onCancel={(e) => { e.preventDefault(); history.back(); }} onClose={() => history.back()}>
      <header>
        <p className="small">
          <b id="model-title">{name ? `${name} in 3D` : model.title}</b><br />
          By <a href={model.home} target="_blank" rel="noreferrer">{model.author}</a>, <a href={src} target="_blank" rel="noreferrer">open on its own site</a>
        </p>
        <button className="btn sm" onClick={() => history.back()}><Icon.close />Close</button>
      </header>
      <div className="stand">
        <p className="muted" role="status">{offline ? "The 3D model needs a connection. Try again when you are back online." : "Opening the 3D model."}</p>
        {!offline && <iframe src={src} title={`${model.title}, by ${model.author}`} allow="autoplay; fullscreen" />}
      </div>
    </dialog>
  );
}
