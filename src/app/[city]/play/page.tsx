import type { Metadata } from "next";
import { Play } from "@/components/play/Play";

export const metadata: Metadata = {
  title: "Find the station",
  description: "One hidden station a day. Six guesses, a map, and how far off you are.",
};
export default function Page() { return <Play />; }
