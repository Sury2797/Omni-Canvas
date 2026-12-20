import type { MetadataRoute } from "next";
import { product, air } from "../lib/air";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: product,
    short_name: product,
    start_url: "/",
    display: "standalone",
    theme_color: air().canvas,
    background_color: air().canvas,
    icons: [
      { src: "/air-192.png", sizes: "192x192", type: "image/png" },
      { src: "/air-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/air-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
