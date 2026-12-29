import { LoadingSpinner } from "@/components/ui/loading-spinner";

export default function EventsLoading() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0f0f0f] px-6">
      <LoadingSpinner label="Loading events" />
    </main>
  );
}
