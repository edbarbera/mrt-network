import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return { name: "Alight", short_name: "Alight", description: "Singapore's MRT on one living map", start_url: "/sg", display: "standalone", background_color: "#78c9c4", theme_color: "#78c9c4", icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }] };
}
