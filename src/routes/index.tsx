import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard" });
  },
  head: () => ({
    meta: [
      { title: "Counter — Store manager" },
      { name: "description", content: "Run your shop: stock, checkout and sales in one place." },
      { property: "og:title", content: "Counter — Store manager" },
      { property: "og:description", content: "Run your shop: stock, checkout and sales in one place." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});
