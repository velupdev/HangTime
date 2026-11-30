import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/jump")({
  head: () => ({
    meta: [
      { title: "Jump Lab — HangTime Plus" },
      {
        name: "description",
        content: "Measure vertical jump from slow-mo video using flight time.",
      },
    ],
  }),
});
