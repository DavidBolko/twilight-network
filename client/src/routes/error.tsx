import { createFileRoute, useSearch } from "@tanstack/react-router";
import ErrorComponent from "../components/ErrorComponent";

const MAX_ERROR_LEN = 160;

export const Route = createFileRoute("/error")({
  validateSearch: (search): { message?: string } => {
    const raw = search.message;
    if (typeof raw !== "string") return {};
    const cleaned = raw.trim().slice(0, MAX_ERROR_LEN);
    if (!cleaned || /https?:\/\//i.test(cleaned)) return {};
    return { message: cleaned };
  },
  component: ErrorPage,
});

function ErrorPage() {
  const { message } = useSearch({ from: Route.id });
  const error = message ? new Error(message) : undefined;
  return <ErrorComponent error={error} />;
}
