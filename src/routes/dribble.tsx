import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/dribble")({
  head: () => ({
    meta: [
      { title: "Dribble Lab — HangTime Plus" },
      {
        name: "description",
        content:
          "Count basketball dribbles with the front camera. Included with HangTime Plus. Video stays on your phone.",
      },
    ],
  }),
});
