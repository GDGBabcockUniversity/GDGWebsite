/** Client for the website’s own event and ticketing API. */

import type { MemberCertificate } from "@/lib/member";
import { getStoredTokens, refreshAccessToken } from "@/lib/auth-service";

export interface PlatformEvent {
  id: string;
  slug: string;
  title: string;
  description?: string;
  cover_image_url?: string;
  location?: string;
  starts_at: string;
  ends_at?: string;
  capacity?: number | null;
  status: "draft" | "published" | "ended" | "cancelled";
  certificate_type: "participation" | "completion";
  registered_count?: number;
  created_at: string;
  updated_at: string;
}

export interface EventRegistration {
  id: string;
  event_id: string;
  user_id: string;
  status: "registered" | "waitlisted" | "cancelled";
  registered_at: string;
  ticket_code?: string | null;
  ticket_id?: string | null;
  checked_in_at?: string | null;
}

export interface EventAttendee {
  user_id: string;
  full_name: string;
  email: string;
  matric_no?: string;
  department?: string;
  registered_at: string;
  checked_in_at?: string | null;
  certificate_status?: "pending" | "issued" | "failed" | null;
  certificate_url?: string | null;
}

export interface EventInput {
  title: string;
  description?: string;
  cover_image_url?: string;
  location?: string;
  starts_at: string;
  ends_at?: string;
  capacity?: number | null;
  status?: "draft" | "published" | "ended" | "cancelled";
}

// ─── Public fetchers (server-safe, no localStorage) ────────────────────────

function authHeaders(token?: string): HeadersInit {
  const t = token || getStoredTokens()?.access_token;
  return {
    "Content-Type": "application/json",
    ...(t ? { Authorization: `Bearer ${t}` } : {}),
  };
}

async function authedFetch(path: string, init: RequestInit): Promise<Response> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: { ...authHeaders(), ...init.headers },
  });
  if (res.status === 401) {
    const newTokens = await refreshAccessToken();
    if (!newTokens) throw new Error("Session expired");
    return fetch(`/api${path}`, {
      ...init,
      headers: { ...authHeaders(newTokens.access_token), ...init.headers },
    });
  }
  return res;
}

/** The caller's own registration for an event, or null if not registered. */
export async function fetchMyRegistration(
  eventId: string
): Promise<EventRegistration | null> {
  const res = await authedFetch(`/events/${eventId}/registration`, {
    method: "GET",
  });
  await requireSuccess(res, "Failed to load your ticket");
  const data = await res.json();
  return data.registration ?? null;
}

export async function registerForEvent(eventId: string): Promise<{
  registration: EventRegistration;
  email_status?: "queued" | "failed" | "skipped";
}> {
  const res = await authedFetch(`/events/${eventId}/register`, { method: "POST" });
  await requireSuccess(res, "Failed to register");
  return res.json();
}

export async function cancelRegistration(eventId: string): Promise<void> {
  const res = await authedFetch(`/events/${eventId}/register`, {
    method: "DELETE",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || err.error || "Failed to cancel registration");
  }
}

/** Admin: list events in any status. */
export async function fetchAdminEvents(status?: string): Promise<PlatformEvent[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : "";
  const res = await authedFetch(`/events/admin/all${query}`, { method: "GET" });
  await requireSuccess(res, "Failed to load events");
  const data = await res.json();
  return data.events || data.data?.events || data.data || [];
}

export async function createEvent(payload: EventInput): Promise<PlatformEvent> {
  const res = await authedFetch("/events", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || err.error || "Failed to create event");
  }
  const data = await res.json();
  return data.event || data.data?.event || data.data;
}

export async function updateEvent(
  id: string,
  payload: Partial<EventInput>
): Promise<PlatformEvent> {
  const res = await authedFetch(`/events/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || err.error || "Failed to update event");
  }
  const data = await res.json();
  return data.event || data.data?.event || data.data;
}

/** Admin: permanently delete an event and its registrations. */
export async function deleteEvent(id: string): Promise<void> {
  const res = await authedFetch(`/events/${id}`, { method: "DELETE" });
  await requireSuccess(res, "Failed to delete event");
}

/** Admin: attendee roster with check-in + certificate state. */
export async function fetchAttendees(eventId: string): Promise<EventAttendee[]> {
  const res = await authedFetch(`/events/${eventId}/attendees`, { method: "GET" });
  await requireSuccess(res, "Failed to load the attendee roster");
  const data = await res.json();
  return data.attendees || data.data?.attendees || data.data || [];
}

export interface EventCheckIn {
  attendee_name: string;
  checked_in_at: string;
  already_checked_in: boolean;
  certificate_status: string;
}

async function requireSuccess(res: Response, fallback: string) {
  if (res.ok) return;
  const error = await res.json().catch(() => ({}));
  throw Object.assign(new Error(error.message || error.error || fallback), { code: error.code });
}

/** Admin: mark attendance and request certificate issuance. */
export async function checkInAttendee(
  eventId: string,
  identifier: { user_id: string } | { ticket_code: string }
): Promise<EventCheckIn> {
  const res = await authedFetch(`/events/${eventId}/checkin`, {
    method: "POST",
    body: JSON.stringify(identifier),
  });
  await requireSuccess(res, "Failed to check in attendee");
  return res.json();
}


export async function fetchMyEventCertificates(): Promise<MemberCertificate[]> {
  const res = await authedFetch("/events/me/certificates", { method: "GET" });
  await requireSuccess(res, "Failed to load event certificates");
  const data = await res.json();
  return data.certificates;
}


export async function uploadEventCover(file: File): Promise<string> {
  const response = await authedFetch("/events/admin/cover", {
    method: "POST",
    headers: { "Content-Type": file.type || "application/octet-stream" },
    body: file,
  });
  await requireSuccess(response, "Failed to upload the cover image");
  const { url } = await response.json();
  return url;
}
