import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, CalendarDays, MapPin } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { fetchPublishedEvents } from "@/lib/server/events/public";

export const revalidate = 60;

export const metadata: Metadata = {
  title: "Events",
  description:
    "Browse upcoming and past GDG Babcock events — register, check in, and earn a certificate.",
  alternates: { canonical: "/events" },
};

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-NG", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default async function EventsPage() {
  const events = await fetchPublishedEvents();
  const now = Date.now();
  const upcoming = events
    .filter((e) => new Date(e.starts_at).getTime() >= now)
    .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime());
  const past = events
    .filter((e) => new Date(e.starts_at).getTime() < now)
    .sort((a, b) => new Date(b.starts_at).getTime() - new Date(a.starts_at).getTime());

  return (
    <main className="min-h-screen bg-[#0f0f0f] px-6 pb-24 pt-36">
      <div className="mx-auto max-w-7xl">
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-gdg-red">
          Events
        </p>
        <h1 className="mt-4 max-w-4xl text-5xl font-bold leading-[1.05] text-gdg-cream sm:text-6xl lg:text-7xl">
          Browse & register for GDG Babcock events.
        </h1>

        <section className="mt-16">
          <h2 className="text-sm font-bold uppercase tracking-[0.2em] text-white/50">
            Upcoming
          </h2>
          {upcoming.length === 0 ? (
            <p className="mt-6 rounded-3xl border border-white/12 bg-[#161616] px-6 py-10 text-center text-white/60">
              No upcoming events right now — check back soon.
            </p>
          ) : (
            <div className="mt-6 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {upcoming.map((event) => (
                <EventCard key={event.id} event={event} />
              ))}
            </div>
          )}
        </section>

        {past.length > 0 && (
          <section className="mt-16">
            <h2 className="text-sm font-bold uppercase tracking-[0.2em] text-white/50">
              Past events
            </h2>
            <div className="mt-6 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {past.map((event) => (
                <EventCard key={event.id} event={event} />
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}

function EventCard({ event }: { event: Awaited<ReturnType<typeof fetchPublishedEvents>>[number] }) {
  return (
    <Link href={`/events/${event.slug}`}
      className="group block h-full rounded-3xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gdg-blue">
      <Card className="flex h-full gap-0 overflow-hidden rounded-3xl border-white/12 bg-[#161616] py-0 transition-colors group-hover:border-white/30">
        {event.cover_image_url && (
          <img src={event.cover_image_url} alt="" loading="lazy" className="aspect-video w-full object-cover" />
        )}
        <CardContent className="flex flex-1 flex-col p-6">
          <p className="flex items-center gap-2 text-xs font-semibold text-gdg-blue">
            <CalendarDays aria-hidden="true" className="size-4 shrink-0" /> {formatDate(event.starts_at)}
          </p>
          <div className="mt-4 flex items-start justify-between gap-4">
            <h3 className="text-xl font-bold text-gdg-cream">{event.title}</h3>
            <ArrowUpRight aria-hidden="true" className="size-5 shrink-0 text-white/40 transition-transform group-hover:-translate-y-1 group-hover:translate-x-1 group-hover:text-white" />
          </div>
          {event.location && <p className="mt-3 flex items-center gap-2 text-sm text-white/60"><MapPin aria-hidden="true" className="size-4 shrink-0" />{event.location}</p>}
          {event.description && <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-white/55">{event.description}</p>}
          {typeof event.capacity === "number" && (
            <p className="mt-auto pt-5 text-xs font-medium text-white/40">
              {event.registered_count ?? 0} / {event.capacity} registered
            </p>
          )}
        </CardContent>
      </Card>
    </Link>
  );
}
