import { createLazyFileRoute } from "@tanstack/react-router";
import { HangTimeApp } from "@/components/jump/jumptime-app";

export const Route = createLazyFileRoute("/jump")({
  component: HangTimeApp,
});
