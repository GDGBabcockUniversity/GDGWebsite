import "server-only";
import { SITE_URL } from "@/lib/content/site";

const dateFormat = new Intl.DateTimeFormat("en-NG", {
  dateStyle: "full",
  timeZone: "Africa/Lagos",
});
const timeFormat = new Intl.DateTimeFormat("en-NG", {
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
  timeZone: "Africa/Lagos",
});

export async function queueTicketEmail(
  event: { title: string; starts_at: string | Date; location?: string | null },
  attendee: { email: string; full_name?: string | null },
  ticketCode: string,
  ticketId: string,
): Promise<"queued" | "failed" | "skipped"> {
  const adminKey = process.env.EVENTS_EMAIL_ADMIN_KEY;
  const projectId = process.env.EVENTS_EMAIL_PROJECT_ID;
  if (!adminKey || !projectId) {
    console.error("Ticket email is not configured");
    return "failed";
  }

  try {
    const startsAt = new Date(event.starts_at);
    const response = await fetch(new URL(`/api/projects/${encodeURIComponent(projectId)}/emails`, process.env.EVENTS_EMAIL_SERVICE_URL || "https://email-service.pxxl.pro"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Admin-Key": adminKey,
      },
      redirect: "error",
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({
        to: attendee.email,
        template: "ticket",
        data: {
          EventName: event.title,
          AttendeeName: attendee.full_name?.trim() || attendee.email,
          EventDate: dateFormat.format(startsAt),
          EventTime: timeFormat.format(startsAt),
          Venue: event.location?.trim() || "To be announced",
          TicketType: "Free admission",
          QRCodeURL: new URL(`/api/events/ticket-qr/${ticketCode}`, SITE_URL).toString(),
          TicketID: ticketId,
        },
      }),
    });
    if (response.status === 202) {
      const { data } = await response.json();
      return data && (!Array.isArray(data) || data.length > 0) ? "queued" : "skipped";
    }
    console.error("Ticket email request rejected", { status: response.status });
  } catch {
    console.error("Ticket email request failed");
  }
  return "failed";
}
