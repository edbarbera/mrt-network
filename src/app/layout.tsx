import type { Metadata, Viewport } from "next";
import { Mona_Sans } from "next/font/google";
import { siteUrl } from "@/lib/site";
import "./globals.css";

const mona = Mona_Sans({ subsets: ["latin"], axes: ["wdth"], variable: "--font-mona", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "Alight: Singapore's MRT on one living map", template: "%s | Alight" },
  description: "Every MRT and LRT station in Singapore on a map that bends to your question: minutes from here, weather there, what is worth getting off for.",
  applicationName: "Alight",
  openGraph: { siteName: "Alight", type: "website", images: [{ url: "/share.png", width: 1200, height: 630, alt: "Alight's map of Singapore's MRT, with the Circle Line drawn as a true circle" }] },
  twitter: { card: "summary_large_image" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#78c9c4" };

// The sea is the colour of Singapore's sky, decided before first paint. Mirrors `sky()` in lib/clock.
const paint = `(function(){try{var p=localStorage.getItem("alight:sky");p=p&&JSON.parse(p);var d=new Date(Date.now()+288e5),m=d.getUTCHours()*60+d.getUTCMinutes();document.documentElement.dataset.sky=p&&p!=="auto"?p:(m>=430&&m<1110?"day":(m>=400&&m<430)||(m>=1110&&m<1160)?"dusk":"night")}catch(e){}})()`;

export default function Root({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={mona.variable} data-sky="day" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: paint }} /></head>
      <body>{children}</body>
    </html>
  );
}
