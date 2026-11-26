export const pageHead = (title: string, description: string) => () => ({
  meta: [
    { title: `${title} — Meridian Terminal` },
    { name: "description", content: description },
    { property: "og:title", content: `${title} — Meridian Terminal` },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ],
});
