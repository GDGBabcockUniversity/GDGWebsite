import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, MapPin } from "lucide-react";
import { notFound } from "next/navigation";
import { fetchEventBySlug } from "@/lib/server/events/public";
import { RegisterButton } from "@/components/events/register-button";
import { SITE_URL, SITE_NAME } from "@/lib/content/site";

interface EventPageProps {
  params: Promise<{ slug: string }>;
}

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("en-NG", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export async function generateMetadata({
  params,
}: EventPageProps): Promise<Metadata> {
  const { slug } = await params;
  const event = await fetchEventBySlug(slug);
  if (!event) {
    return { title: "Event not found" };
  }

  // The `title` field is bare — the layout's title template appends
  // " — GDG Babcock". Open Graph/Twitter titles are not templated, so they
  // carry the full string themselves.
  const fullTitle = `${event.title} — GDG Babcock`;
  const description =
    event.description || `Join ${event.title} with GDG Babcock.`;

  return {
    title: event.title,
    description,
    alternates: { canonical: `/events/${slug}` },
    openGraph: {
      title: fullTitle,
      description,
      type: "article",
      siteName: SITE_NAME,
      url: `${SITE_URL}/events/${slug}`,
      ...(event.cover_image_url ? { images: [event.cover_image_url] } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description,
      ...(event.cover_image_url ? { images: [event.cover_image_url] } : {}),
    },
  };
}

export default async function EventPage({ params }: EventPageProps) {
  const { slug } = await params;
  const event = await fetchEventBySlug(slug);
  if (!event) {
    notFound();
  }

  const capacityFull =
    typeof event.capacity === "number" &&
    (event.registered_count ?? 0) >= event.capacity;

  // Event structured data (build5 SEO pass) — eligible for event rich results.
  const eventJsonLd = {
    "@context": "https://schema.org",
    "@type": "Event",
    name: event.title,
    startDate: event.starts_at,
    ...(event.ends_at ? { endDate: event.ends_at } : {}),
    eventStatus:
      event.status === "cancelled"
        ? "https://schema.org/EventCancelled"
        : "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    ...(event.location
      ? { location: { "@type": "Place", name: event.location } }
      : {}),
    ...(event.description ? { description: event.description } : {}),
    ...(event.cover_image_url ? { image: [event.cover_image_url] } : {}),
    organizer: { "@type": "Organization", name: SITE_NAME, url: SITE_URL },
    url: `${SITE_URL}/events/${event.slug}`,
  };

  return (
    <main className="min-h-screen bg-[#0f0f0f] px-6 pb-24 pt-36">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(eventJsonLd) }}
      />
      <div className="mx-auto max-w-4xl">
        <Link href="/events" className="mb-8 inline-flex items-center gap-2 text-sm font-semibold text-white/60 transition-colors hover:text-white">
          <ArrowLeft aria-hidden="true" className="size-4" /> All events
        </Link>
        {event.cover_image_url && (
          <img
            src={event.cover_image_url}
            alt=""
            className="mb-8 aspect-[16/9] w-full rounded-3xl border border-white/12 object-cover"
          />
        )}
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-gdg-red">
          {formatDateTime(event.starts_at)}
        </p>
        <h1 className="mt-4 text-4xl font-bold leading-[1.05] text-gdg-cream sm:text-5xl">
          {event.title}
        </h1>
        {event.location && (
          <p className="mt-4 flex items-center gap-2 text-base text-white/60"><MapPin aria-hidden="true" className="size-4 shrink-0 text-gdg-blue" />{event.location}</p>
        )}
        {event.description && (
          <p className="mt-6 whitespace-pre-line text-base leading-relaxed text-white/70">
            {event.description}
          </p>
        )}
        {typeof event.capacity === "number" && (
          <p className="mt-4 text-sm font-medium text-white/40">
            {event.registered_count ?? 0} / {event.capacity} registered
          </p>
        )}

        <div className="mt-10 rounded-3xl border border-white/12 bg-[#161616] p-6 sm:p-8">
          <RegisterButton
            eventId={event.id}
            capacityFull={capacityFull}
            startsAt={event.starts_at}
            published={event.status === "published"}
          />
        </div>
      </div>
    </main>
  );
}
