import { and, asc, desc, eq, getTableColumns, gte, inArray, lt, ne, sql } from "drizzle-orm";
import { eventDatabase } from "./db";
import { certificates, checkins, events, registrations } from "./schema";

const now = sql`CURRENT_TIMESTAMP`;
const eventColumns = getTableColumns(events);
const publicStatuses = ["published", "ended"];
const active = eq(registrations.status, "registered");
const registrationCheckin = and(
  eq(checkins.event_id, registrations.event_id),
  eq(checkins.user_id, registrations.user_id)
);
const editableFields = ["title", "description", "cover_image_url", "location", "starts_at", "ends_at", "capacity", "status"];

// Keep date values on the existing API wire format. Drizzle's string mode
// lets PostgreSQL parse inputs and retains its exact timestamp precision.
const asDate = (value) => value == null ? null : new Date(value);

function formatEvent(event) {
  if (!event) return null;
  return {
    ...event,
    starts_at: asDate(event.starts_at),
    ends_at: asDate(event.ends_at),
    created_at: asDate(event.created_at),
    updated_at: asDate(event.updated_at),
  };
}

function eventError(statusCode, message) {
  return Object.assign(new Error(message), { statusCode });
}

async function lockEvent(tx, eventId) {
  const [event] = await tx.select({
    ...eventColumns,
    registration_open: sql`${events.starts_at} > clock_timestamp()`,
  }).from(events).where(eq(events.id, eventId)).for("update");
  if (!event) throw eventError(404, "Event not found");
  return formatEvent(event);
}

function countRegistered(db, eventId) {
  return db.$count(registrations, and(eq(registrations.event_id, eventId), active));
}

function eventsWithCount(db) {
  return db.select({
    ...eventColumns,
    registered_count: countRegistered(db, events.id),
  }).from(events);
}

async function getRegistration(db, eventId, userId) {
  const [registration] = await db.select({
    id: registrations.id,
    event_id: registrations.event_id,
    user_id: registrations.user_id,
    status: registrations.status,
    registered_at: registrations.registered_at,
    ticket_id: registrations.ticket_id,
    ticket_code: sql`CASE WHEN ${inArray(events.status, publicStatuses)} AND ${active} THEN ${registrations.ticket_code} END`,
    checked_in_at: checkins.checked_in_at,
  }).from(registrations)
    .innerJoin(events, eq(events.id, registrations.event_id))
    .leftJoin(checkins, registrationCheckin)
    .where(and(eq(registrations.event_id, eventId), eq(registrations.user_id, userId), ne(registrations.status, "cancelled")));
  return registration ? {
    ...registration,
    registered_at: asDate(registration.registered_at),
    checked_in_at: asDate(registration.checked_in_at),
  } : null;
}

class EventModel {
  static async create(data) {
    const [event] = await eventDatabase().insert(events).values({
      slug: data.slug,
      title: data.title,
      description: data.description || null,
      cover_image_url: data.cover_image_url || null,
      location: data.location || null,
      starts_at: data.starts_at,
      ends_at: data.ends_at || null,
      capacity: data.capacity ?? null,
      status: data.status || "draft",
      created_by: data.created_by || null,
    }).returning();
    return formatEvent(event);
  }

  static async update(id, data) {
    const fields = Object.fromEntries(editableFields
      .filter((key) => Object.hasOwn(data, key) && data[key] !== undefined)
      .map((key) => [key, data[key]]));
    if (!Object.keys(fields).length) throw new Error("No valid fields to update");

    return eventDatabase().transaction(async (tx) => {
      await lockEvent(tx, id);
      if (data.capacity != null && data.capacity < await countRegistered(tx, id)) {
        throw eventError(409, "Capacity cannot be lower than the confirmed registration count");
      }
      const [event] = await tx.update(events).set({ ...fields, updated_at: now })
        .where(eq(events.id, id)).returning();
      return formatEvent(event);
    });
  }

  static async delete(id) {
    const [event] = await eventDatabase().delete(events)
      .where(eq(events.id, id)).returning({ id: events.id });
    return Boolean(event);
  }

  static async findById(id) {
    const [event] = await eventDatabase().select().from(events).where(eq(events.id, id));
    return formatEvent(event);
  }

  static async findBySlug(slug) {
    const [event] = await eventsWithCount(eventDatabase()).where(eq(events.slug, slug));
    return formatEvent(event);
  }

  static async list({ upcoming } = {}) {
    const timeFilter = upcoming === true ? gte(events.starts_at, now)
      : upcoming === false ? lt(events.starts_at, now) : undefined;
    const rows = await eventsWithCount(eventDatabase())
      .where(and(eq(events.status, "published"), timeFilter)).orderBy(asc(events.starts_at));
    return rows.map(formatEvent);
  }

  static async adminList({ status } = {}) {
    const rows = await eventsWithCount(eventDatabase())
      .where(status ? eq(events.status, status) : undefined).orderBy(desc(events.starts_at));
    return rows.map(formatEvent);
  }

  static async register(eventId, user) {
    return eventDatabase().transaction(async (tx) => {
      const event = await lockEvent(tx, eventId);
      const registration = await getRegistration(tx, eventId, user.id);
      if (registration?.status === "registered") return { registration, event, created: false };
      if (event.status !== "published" || !event.registration_open) {
        throw eventError(409, "Event is not open for registration");
      }
      if (registration?.status === "waitlisted") {
        throw eventError(409, "You are already on the waitlist");
      }
      if (event.capacity !== null && await countRegistered(tx, eventId) >= event.capacity) {
        throw Object.assign(eventError(409, "Event is full"), { code: "EVENT_FULL" });
      }

      const attendee = {
        status: "registered",
        full_name: user.full_name ?? null,
        email: user.email,
        matric_no: user.matric_no ?? null,
        department: user.department ?? null,
      };
      await tx.insert(registrations).values({ event_id: eventId, user_id: user.id, ...attendee })
        .onConflictDoUpdate({
          target: [registrations.event_id, registrations.user_id],
          set: { ...attendee, registered_at: now },
        });
      return { registration: await getRegistration(tx, eventId, user.id), event, created: true };
    });
  }

  static async hasActiveTicket(ticketCode) {
    const [ticket] = await eventDatabase().select({ id: registrations.id }).from(registrations)
      .innerJoin(events, eq(events.id, registrations.event_id))
      .where(and(eq(registrations.ticket_code, ticketCode), active, inArray(events.status, publicStatuses)));
    return Boolean(ticket);
  }

  static async cancelRegistration(eventId, userId) {
    return eventDatabase().transaction(async (tx) => {
      await lockEvent(tx, eventId);
      const registration = await getRegistration(tx, eventId, userId);
      if (registration?.checked_in_at) throw eventError(409, "A checked-in ticket cannot be cancelled");
      const [row] = await tx.update(registrations).set({ status: "cancelled" })
        .where(and(eq(registrations.event_id, eventId), eq(registrations.user_id, userId),
          inArray(registrations.status, ["registered", "waitlisted"])))
        .returning({ id: registrations.id });
      return row ?? null;
    });
  }

  static async getRegistration(eventId, userId) {
    return getRegistration(eventDatabase(), eventId, userId);
  }

  static async listAttendees(eventId) {
    const rows = await eventDatabase().select({
      user_id: registrations.user_id,
      full_name: registrations.full_name,
      email: registrations.email,
      matric_no: registrations.matric_no,
      department: registrations.department,
      registered_at: registrations.registered_at,
      checked_in_at: checkins.checked_in_at,
      certificate_status: certificates.status,
      certificate_url: certificates.download_url,
    }).from(registrations)
      .leftJoin(checkins, registrationCheckin)
      .leftJoin(certificates, and(eq(certificates.event_id, registrations.event_id), eq(certificates.user_id, registrations.user_id)))
      .where(and(eq(registrations.event_id, eventId), active)).orderBy(asc(registrations.registered_at));
    return rows.map((row) => ({
      ...row, registered_at: asDate(row.registered_at), checked_in_at: asDate(row.checked_in_at),
    }));
  }

  static async certificates(userId) {
    const rows = await eventDatabase().select({
      id: certificates.id, title: certificates.title, event: events.title,
      issued_at: certificates.issued_at, url: certificates.download_url,
    }).from(certificates).leftJoin(events, eq(events.id, certificates.event_id))
      .where(and(eq(certificates.user_id, userId), eq(certificates.status, "issued")))
      .orderBy(desc(certificates.issued_at));
    return rows.map((row) => ({ ...row, issued_at: asDate(row.issued_at) }));
  }

  static async attendance() {
    const db = eventDatabase();
    return db.select({
      event_id: events.id, title: events.title, slug: events.slug,
      registrations: countRegistered(db, events.id),
      checkins: db.$count(checkins, eq(checkins.event_id, events.id)),
    }).from(events).orderBy(desc(events.starts_at));
  }

  static async checkIn(eventId, { userId, ticketCode }, adminId) {
    return eventDatabase().transaction(async (tx) => {
      const event = await lockEvent(tx, eventId);
      if (!publicStatuses.includes(event.status)) {
        throw eventError(409, "This event is not available for check-in");
      }
      const match = ticketCode
        ? ticketCode.length === 6
          ? eq(registrations.ticket_id, ticketCode.toUpperCase())
          : eq(registrations.ticket_code, ticketCode.toLowerCase())
        : eq(registrations.user_id, userId);
      const [attendee] = await tx.select({
        user_id: registrations.user_id, full_name: registrations.full_name, email: registrations.email,
      }).from(registrations).where(and(eq(registrations.event_id, eventId), match, active));
      if (!attendee) {
        throw eventError(404, ticketCode ? "This ticket is invalid for this event" : "User is not registered for this event");
      }

      const keys = { event_id: eventId, user_id: attendee.user_id };
      const [inserted] = await tx.insert(checkins).values({ ...keys, checked_in_by: adminId })
        .onConflictDoNothing({ target: [checkins.event_id, checkins.user_id] })
        .returning({ checked_in_at: checkins.checked_in_at });
      const checkin = inserted ?? (await tx.select({ checked_in_at: checkins.checked_in_at }).from(checkins)
        .where(and(eq(checkins.event_id, eventId), eq(checkins.user_id, attendee.user_id))))[0];

      const type = event.certificate_type === "completion" ? "Completion" : "Participation";
      await tx.insert(certificates).values({ ...keys, title: `Certificate of ${type} — ${event.title}` })
        .onConflictDoNothing({ target: [certificates.user_id, certificates.event_id] });
      const [certificate] = await tx.select().from(certificates)
        .where(and(eq(certificates.event_id, eventId), eq(certificates.user_id, attendee.user_id)));

      return {
        event, attendee, alreadyCheckedIn: !inserted,
        checkedInAt: asDate(checkin.checked_in_at),
        certificate: {
          ...certificate, created_at: asDate(certificate.created_at), issued_at: asDate(certificate.issued_at),
        },
      };
    });
  }

  static async markCertificateIssued(certId, uniqueId, downloadUrl) {
    await eventDatabase().update(certificates).set({
      status: "issued", cert_service_unique_id: uniqueId, download_url: downloadUrl, issued_at: now,
    }).where(eq(certificates.id, certId));
  }

  static async markCertificateFailed(certId) {
    await eventDatabase().update(certificates).set({ status: "failed" }).where(eq(certificates.id, certId));
  }
}

export default EventModel;
