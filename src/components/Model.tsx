"use client";
import { useState } from "react";
import { useCity } from "@/state/city";
import { useApp } from "@/state/store";
import { openOverlay, Overlay } from "./Overlay";

export function ModelButton({ station = "", children }: { station?: string; children: React.ReactNode }) {
  return <button className="btn" onClick={() => openOverlay({ kind: "model", station })}>{children}</button>;
}

/** Another author's 3D model, framed from their own site. Nothing is fetched from it until it is opened. */
export function Model() {
  const { meta } = useCity(), over = useApp((s) => s.over);
  return over?.kind === "model" && meta.model ? <Open model={meta.model} at={over.station} /> : null;
}

function Open({ model, at }: { model: NonNullable<ReturnType<typeof useCity>["meta"]["model"]>; at: string }) {
  const { network } = useCity(), [offline] = useState(() => !navigator.onLine);
  const src = at ? `${model.url}/?station=${encodeURIComponent(at)}` : model.url, name = network?.station.get(at)?.name;
  return (
    <Overlay title={name ? `${name} in 3D` : model.title} by={<>By <a href={model.home} target="_blank" rel="noreferrer">{model.author}</a>, <a href={src} target="_blank" rel="noreferrer">open on its own site</a></>}>
      <div className="stand">
        <p className="muted" role="status">{offline ? "The 3D model needs a connection. Try again when you are back online." : "Opening the 3D model."}</p>
        {!offline && <iframe src={src} title={`${model.title}, by ${model.author}`} allow="autoplay; fullscreen" />}
      </div>
    </Overlay>
  );
}
