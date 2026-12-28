import "server-only";
import { unstable_cache } from "next/cache";
import type { PlatformEvent } from "@/lib/events-service";
import EventService from "./service";

const cachedEvents = unstable_cache(
  async (): Promise<PlatformEvent[]> => EventService.listPublished(),
  ["published-events"],
  { tags: ["events"], revalidate: 60 }
);

const cachedEvent = unstable_cache(
  async (slug: string): Promise<PlatformEvent | null> => EventService.getBySlug(slug),
  ["public-event"],
  { tags: ["events"], revalidate: 60 }
);

export async function fetchPublishedEvents() {
  return process.env.EVENTS_DATABASE_URL ? cachedEvents() : [];
}

export async function fetchEventBySlug(slug: string) {
  return process.env.EVENTS_DATABASE_URL ? cachedEvent(slug) : null;
}
