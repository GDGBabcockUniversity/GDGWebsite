import { sql } from "drizzle-orm";
import { boolean, check, index, integer, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

// Maps the existing database/events.sql schema. That file also installs the
// PostgreSQL trigger that issues and revokes ticket codes.
const timestampWithZone = (name) => timestamp(name, { withTimezone: true, mode: "string" });

export const events = pgTable("events", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  description: text("description"),
  cover_image_url: text("cover_image_url"),
  location: text("location"),
  starts_at: timestampWithZone("starts_at").notNull(),
  ends_at: timestampWithZone("ends_at"),
  capacity: integer("capacity"),
  status: text("status").notNull().default("draft"),
  certificate_type: text("certificate_type").notNull().default("participation"),
  created_by: uuid("created_by"),
  created_at: timestampWithZone("created_at").defaultNow(),
  updated_at: timestampWithZone("updated_at").defaultNow(),
}, (table) => [
  check("events_status_check", sql`${table.status} IN ('draft', 'published', 'ended', 'cancelled')`),
  check("events_certificate_type_check", sql`${table.certificate_type} IN ('participation', 'completion')`),
  index("idx_events_slug").on(table.slug),
  index("idx_events_status").on(table.status),
  index("idx_events_starts_at").on(table.starts_at),
]);

export const registrations = pgTable("event_registrations", {
  id: uuid("id").primaryKey().defaultRandom(),
  event_id: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  user_id: uuid("user_id").notNull(),
  status: text("status").notNull().default("registered"),
  registered_at: timestampWithZone("registered_at").defaultNow(),
  full_name: text("full_name"),
  email: text("email").notNull(),
  matric_no: text("matric_no"),
  department: text("department"),
  ticket_code: text("ticket_code"),
  ticket_id: text("ticket_id"),
}, (table) => [
  unique("event_registrations_event_id_user_id_key").on(table.event_id, table.user_id),
  check("event_registrations_status_check", sql`${table.status} IN ('registered', 'waitlisted', 'cancelled')`),
  index("idx_event_registrations_event_id").on(table.event_id),
  index("idx_event_registrations_user_id").on(table.user_id),
  uniqueIndex("idx_event_ticket_id").on(table.event_id, table.ticket_id)
    .where(sql`${table.ticket_id} IS NOT NULL`),
  uniqueIndex("idx_event_registrations_ticket_code").on(table.ticket_code)
    .where(sql`${table.ticket_code} IS NOT NULL`),
]);

export const checkins = pgTable("event_checkins", {
  id: uuid("id").primaryKey().defaultRandom(),
  event_id: uuid("event_id").notNull().references(() => events.id, { onDelete: "cascade" }),
  user_id: uuid("user_id").notNull(),
  checked_in_by: uuid("checked_in_by"),
  checked_in_at: timestampWithZone("checked_in_at").defaultNow(),
}, (table) => [
  unique("event_checkins_event_id_user_id_key").on(table.event_id, table.user_id),
  index("idx_event_checkins_event_id").on(table.event_id),
  index("idx_event_checkins_user_id").on(table.user_id),
]);

export const certificates = pgTable("certificates", {
  id: uuid("id").primaryKey().defaultRandom(),
  user_id: uuid("user_id").notNull(),
  event_id: uuid("event_id").references(() => events.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  cert_service_unique_id: text("cert_service_unique_id"),
  download_url: text("download_url"),
  status: text("status").notNull().default("pending"),
  issued_at: timestampWithZone("issued_at"),
  is_shareable: boolean("is_shareable").default(true),
  created_at: timestampWithZone("created_at").defaultNow(),
}, (table) => [
  unique("certificates_user_id_event_id_key").on(table.user_id, table.event_id),
  check("certificates_status_check", sql`${table.status} IN ('pending', 'issued', 'failed')`),
  index("idx_certificates_user_id").on(table.user_id),
]);
