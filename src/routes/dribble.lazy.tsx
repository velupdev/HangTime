import { createLazyFileRoute } from "@tanstack/react-router";
import { DribbleGate } from "@/components/dribble/dribble-gate";

export const Route = createLazyFileRoute("/dribble")({
  component: DribbleGate,
});
