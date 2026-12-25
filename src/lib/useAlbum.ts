"use client";
import { useSyncExternalStore } from "react";
import { useCity } from "@/state/city";
import { emptyAlbum, readAlbum, subscribeAlbum, type Album } from "./album";

/** The current city's album: a map of station id to postmark. */
export function useAlbum(): Album {
  const { meta } = useCity();
  return useSyncExternalStore(subscribeAlbum, () => readAlbum(meta.id), () => emptyAlbum);
}
