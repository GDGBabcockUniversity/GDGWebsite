import { queueTicketEmail } from "@/lib/server/events/ticket-email";
import { ticketPng } from "@/lib/server/events/ticket-qr";
import { coverFormat, MAX_EVENT_COVER_BYTES, saveEventCover } from "@/lib/server/events/cover";
import { revalidatePath, revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import EventService from "@/lib/server/events/service";
import EventStore from "@/lib/server/events/store";

export const runtime = "nodejs";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const ticketCode = /^[a-f0-9]{32}$/;
const checkInCode = /^(?:[A-HJ-NP-Z2-9]{6}|[a-f0-9]{32})$/i;

function fail(statusCode: number, message: string): never {
  throw Object.assign(new Error(message), { statusCode });
}

function json(data: object, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

async function profile(request: Request, admin = false) {
  const authorization = request.headers.get("authorization");
  if (!authorization || !/^Bearer \S+$/.test(authorization)) {
    fail(401, "Authentication required");
  }
  const base = process.env.AUTH_V2_API_URL || process.env.NEXT_PUBLIC_AUTH_API_URL || "https://auth.gdgbabcock.com";
  const response = await fetch(new URL("/auth/me", base), {
    headers: { authorization },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  }).catch(() => fail(503, "Identity service unavailable"));
  if (response.status === 401) fail(401, "Sign in again to continue");
  if (response.status === 403) fail(403, "This account cannot access events");
  if (!response.ok) fail(503, "Identity service unavailable");
  const { user } = await response.json();
  if (!user || !uuid.test(user.id) || typeof user.email !== "string") {
    fail(503, "Identity service returned an invalid profile");
  }
  if (user.is_active === false || (admin && !(Array.isArray(user.roles) && user.roles.includes("admin")))) {
    fail(403, "Insufficient permissions");
  }
  return user;
}

async function bodyOf(request: Request) {
  const body = await request.json().catch(() => fail(400, "Invalid request body"));
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    fail(400, "Invalid request body");
  }
  return body;
}

async function handle(request: Request, context: { params: Promise<{ path?: string[] }> }) {
  try {
    const { path = [] } = await context.params;
    const [id, action] = path;
    const method = request.method;
    if (path.length > 2) fail(404, "Event endpoint not found");

    if (path.length === 0 && method === "GET") {
      return json({ events: await EventService.listPublished() });
    }
    if (path.length === 0 && method === "POST") {
      const user = await profile(request, true);
      const event = await EventService.createEvent(await bodyOf(request), user.id);
      revalidateTag("events");
      revalidatePath("/events");
      return json({ event }, 201);
    }
    if (id === "admin" && action === "cover" && method === "POST") {
      await profile(request, true);
      if (Number(request.headers.get("content-length")) > MAX_EVENT_COVER_BYTES) {
        fail(413, "Cover images must be 3 MB or smaller");
      }
      const bytes = new Uint8Array(await request.arrayBuffer());
      if (bytes.length > MAX_EVENT_COVER_BYTES) fail(413, "Cover images must be 3 MB or smaller");
      const format = coverFormat(bytes);
      if (!format) fail(415, "Choose a JPEG, PNG, or WebP image");
      return json({ url: await saveEventCover(bytes, format) }, 201);
    }
    if (id === "admin" && method === "GET") {
      await profile(request, true);
      if (action === "attendance") return json({ event_attendance: await EventStore.attendance() });
      if (action === "all") {
        const status = new URL(request.url).searchParams.get("status") ?? undefined;
        return json({ events: await EventService.listForAdmin({ status }) });
      }
      fail(404, "Event endpoint not found");
    }
    if (id === "me" && action === "certificates" && method === "GET") {
      const user = await profile(request);
      return json({ certificates: await EventStore.certificates(user.id) });
    }
    if (id === "ticket-qr" && action && method === "GET") {
      if (!ticketCode.test(action) || !await EventStore.hasActiveTicket(action)) {
        fail(404, "Ticket not found");
      }
      return new Response(new Uint8Array(await ticketPng(action)), {
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
          "X-Robots-Tag": "noindex, nofollow",
        },
      });
    }
    if (id && !action && method === "GET") {
      const event = await EventService.getBySlug(id);
      if (!event) fail(404, "Event not found");
      return json({ event });
    }
    if (!id || !uuid.test(id)) fail(404, "Event not found");

    if (!action && method === "PUT") {
      await profile(request, true);
      const event = await EventService.updateEvent(id, await bodyOf(request));
      revalidateTag("events");
      revalidatePath("/events");
      return json({ event });
    }
    if (!action && method === "DELETE") {
      await profile(request, true);
      const deleted = await EventStore.delete(id);
      if (deleted) {
        revalidateTag("events");
        revalidatePath("/events");
      }
      // A repeated delete succeeds, making retries safe.
      return json({ success: true });
    }
    if (action === "registration" && method === "GET") {
      const user = await profile(request);
      return json({ registration: await EventService.getMyRegistration(id, user.id) });
    }
    if (action === "register" && method === "POST") {
      const user = await profile(request);
      const { registration, event, created } = await EventService.register(id, user);
      revalidateTag("events");
      const emailStatus = created && registration?.ticket_code
        ? await queueTicketEmail(event, user, registration.ticket_code, registration.ticket_id || registration.ticket_code)
        : undefined;
      return json({ registration, email_status: emailStatus });
    }
    if (action === "register" && method === "DELETE") {
      const user = await profile(request);
      await EventService.cancelRegistration(id, user.id);
      revalidateTag("events");
      return json({ success: true });
    }
    if (action === "attendees" && method === "GET") {
      await profile(request, true);
      return json({ attendees: await EventService.listAttendees(id) });
    }
    if (action === "checkin" && method === "POST") {
      const admin = await profile(request, true);
      const { user_id, ticket_code } = await bodyOf(request);
      const hasUser = user_id !== undefined;
      const hasTicket = ticket_code !== undefined;
      if (hasUser === hasTicket ||
          (hasUser && (typeof user_id !== "string" || !uuid.test(user_id))) ||
          (hasTicket && (typeof ticket_code !== "string" || !checkInCode.test(ticket_code)))) {
        fail(400, "Supply a valid user ID or ticket code");
      }
      const result = await EventService.checkIn(id, { userId: user_id, ticketCode: ticket_code }, admin.id);
      return json({
        attendee_name: result.attendee.full_name || result.attendee.email,
        checked_in_at: result.checkedInAt,
        already_checked_in: result.alreadyCheckedIn,
        certificate_status: result.certificate.status,
      });
    }
    fail(404, "Event endpoint not found");
  } catch (error) {
    const expected = error instanceof Error && "statusCode" in error && typeof error.statusCode === "number";
    if (!expected) console.error("Event request failed", error instanceof Error ? error.name : "Unknown error");
    return json({
      error: expected ? error.message : "Event request failed",
      ...(expected && "code" in error && error.code === "EVENT_FULL" ? { code: error.code } : {}),
    }, expected ? error.statusCode as number : 500);
  }
}

export { handle as GET, handle as POST, handle as PUT, handle as DELETE };
