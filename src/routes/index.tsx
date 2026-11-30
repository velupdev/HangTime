import { createFileRoute } from "@tanstack/react-router";
import { SuiteHub } from "@/components/suite/hub";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "HangTime Plus" },
      {
        name: "description",
        content:
          "Jump Lab measures a vertical. Dribble Lab counts bounces with the front camera. Video stays on your phone.",
      },
    ],
  }),
  component: SuiteHub,
});
