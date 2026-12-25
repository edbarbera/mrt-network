import { notFound } from "next/navigation";
import { cities } from "@/cities";
import { Shell } from "@/components/Shell";

export const generateStaticParams = () => Object.keys(cities).map((city) => ({ city }));

export default async function CityLayout({ children, params }: { children: React.ReactNode; params: Promise<{ city: string }> }) {
  const city = cities[(await params).city];
  if (!city) notFound();
  return <Shell city={city}>{children}</Shell>;
}
