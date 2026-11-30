import { createFileRoute } from "@tanstack/react-router";
import RivalryPage from "@/components/rivalry/RivalryPage";

export const Route = createFileRoute("/rivalry")({
  component: RivalryPage,
  loader: ({ context: { loadDirs } }) => loadDirs(),
});
