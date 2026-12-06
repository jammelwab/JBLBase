import { createFileRoute } from "@tanstack/react-router";
import IdolsPage from "@/components/idols/IdolsPage";

export const Route = createFileRoute("/idols")({
  component: IdolsPage,
  loader: ({ context: { loadDirs } }) => loadDirs(),
});
