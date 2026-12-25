import type { MetadataRoute } from "next";
import { cities } from "@/cities";
import { lines, stations } from "@/cities/content";
import { siteUrl } from "@/lib/site";
export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteUrl;
  return Object.keys(cities).flatMap((c) => ["", "/plan", "/years", "/album", "/play", "/about", ...lines(c).map((l) => `/line/${l.id.toLowerCase()}`), ...stations(c).map((s) => `/${s.id}`)].map((p) => ({ url: `${base}/${c}${p}` })));
}
