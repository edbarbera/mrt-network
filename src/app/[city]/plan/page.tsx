import type { Metadata } from "next";
import { Suspense } from "react";
import { notices } from "@/cities/content";
import { Planner } from "@/components/Planner";
export const metadata: Metadata = { title: "Plan a trip", description: "Fastest route or fewest changes, the fare, the weather at the other end, the last train that still makes it, and a nudge before your stop." };
export default async function Plan({ params }: { params: Promise<{ city: string }> }) {
  const hours = notices((await params).city).filter((n) => n.hours);
  return <><h1 className="display">Plan a trip</h1><Suspense><Planner notices={hours} /></Suspense></>;
}
