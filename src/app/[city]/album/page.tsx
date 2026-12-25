import type { Metadata } from "next";
import { Suspense } from "react";
import { Album } from "@/components/album/Album";

export const metadata: Metadata = {
  title: "Stamp album",
  description: "Every station is a stamp. Visit one to have it postmarked.",
};
export default function Page() {
  return <Suspense fallback={<h1 className="display">Stamp album</h1>}><Album /></Suspense>;
}
