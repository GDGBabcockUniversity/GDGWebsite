"use client";

import { LoadingSpinner } from "@/components/ui/loading-spinner";

import { useEffect, useRef, useState } from "react";
import * as AlertDialog from "@radix-ui/react-alert-dialog";
import Link from "next/link";
import {
  createEvent,
  deleteEvent,
  fetchAdminEvents,
  updateEvent,
  uploadEventCover,
  type EventInput,
  type PlatformEvent,
} from "@/lib/events-service";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

const EMPTY_FORM: EventInput = {
  title: "",
  description: "",
  location: "",
  starts_at: "",
  ends_at: "",
  capacity: undefined,
  status: "draft",
  cover_image_url: "",
};

function toDatetimeLocal(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-NG", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function AdminEventsPage() {
  const [events, setEvents] = useState<PlatformEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<EventInput>(EMPTY_FORM);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [eventToDelete, setEventToDelete] = useState<PlatformEvent | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const deleteTrigger = useRef<HTMLButtonElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadEvents = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const all = await fetchAdminEvents();
      setEvents(all.sort(
        (a, b) => new Date(b.starts_at).getTime() - new Date(a.starts_at).getTime()
      ));
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Failed to load events");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEvents();
  }, []);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setCoverFile(null);
    setError(null);
    setShowForm(true);
  };

  const openEdit = (event: PlatformEvent) => {
    setEditingId(event.id);
    setForm({
      title: event.title,
      description: event.description || "",
      location: event.location || "",
      starts_at: toDatetimeLocal(event.starts_at),
      ends_at: toDatetimeLocal(event.ends_at),
      capacity: event.capacity ?? undefined,
      status: event.status,
      cover_image_url: event.cover_image_url || "",
    });
    setCoverFile(null);
    setError(null);
    setShowForm(true);
  };

  const handleDelete = async () => {
    if (!eventToDelete || deletingId) return;
    const event = eventToDelete;
    setDeletingId(event.id);
    setDeleteError(null);
    try {
      await deleteEvent(event.id);
      if (editingId === event.id) setShowForm(false);
      setEventToDelete(null);
      await loadEvents();
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : "Failed to delete event");
    } finally {
      setDeletingId(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload: EventInput = {
        ...form,
        starts_at: form.starts_at ? new Date(form.starts_at).toISOString() : "",
        ends_at: form.ends_at ? new Date(form.ends_at).toISOString() : undefined,
        capacity: form.capacity ? Number(form.capacity) : null,
      };
      if (coverFile) {
        if (coverFile.size > 3 * 1024 * 1024) throw new Error("Cover images must be 3 MB or smaller");
        payload.cover_image_url = await uploadEventCover(coverFile);
        setForm((current) => ({ ...current, cover_image_url: payload.cover_image_url }));
        setCoverFile(null);
      }
      if (editingId) {
        await updateEvent(editingId, payload);
      } else {
        await createEvent(payload);
      }
      setShowForm(false);
      await loadEvents();
    } catch (err: any) {
      setError(err?.message || "Failed to save event");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-3xl font-bold text-gdg-cream">Events</h2>
        <Button className="rounded-full" onClick={openCreate}>New event</Button>
      </div>

      {showForm && (
        <Card className="mt-8 border-white/12 bg-[#161616] p-6">
        <form
          onSubmit={handleSubmit}
        >
          <h2 className="text-lg font-bold text-gdg-cream">
            {editingId ? "Edit event" : "New event"}
          </h2>

          <fieldset disabled={saving} className="mt-6 grid gap-4 sm:grid-cols-2">
            <Field id="event-title" label="Title">
              <Input id="event-title"
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </Field>
            <Field id="event-location" label="Location">
              <Input id="event-location"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
              />
            </Field>
            <Field id="event-starts" label="Starts at">
              <Input id="event-starts"
                required
                type="datetime-local"
                value={form.starts_at}
                onChange={(e) => setForm({ ...form, starts_at: e.target.value })}
              />
            </Field>
            <Field id="event-ends" label="Ends at">
              <Input id="event-ends"
                type="datetime-local"
                value={form.ends_at}
                onChange={(e) => setForm({ ...form, ends_at: e.target.value })}
              />
            </Field>
            <Field id="event-capacity" label="Capacity (blank = unlimited)">
              <Input id="event-capacity"
                type="number"
                min={1}
                value={form.capacity ?? ""}
                onChange={(e) =>
                  setForm({
                    ...form,
                    capacity: e.target.value ? Number(e.target.value) : undefined,
                  })
                }
              />
            </Field>
            <Field id="event-cover" label="Cover image">
              <Input
                key={editingId ?? "new"}
                id="event-cover"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                aria-describedby="event-cover-help"
                onChange={(e) => setCoverFile(e.target.files?.[0] ?? null)}
              />
              <p id="event-cover-help" className="mt-1 text-xs text-white/60">JPEG, PNG, or WebP up to 3 MB.</p>
              {form.cover_image_url && (
                <div className="mt-3 flex items-center gap-3">
                  <img src={form.cover_image_url} alt="Current event cover" className="h-16 w-24 rounded-md object-cover" />
                  <Button type="button" size="sm" variant="outline" disabled={saving}
                    onClick={() => setForm({ ...form, cover_image_url: "" })}>
                    Remove current cover
                  </Button>
                </div>
              )}
            </Field>
            <Field id="event-status" label="Status">
              <Select
                disabled={saving}
                value={form.status}
                onValueChange={(status) => setForm({ ...form, status: status as EventInput["status"] })}
              >
                <SelectTrigger id="event-status" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">Draft</SelectItem>
                  <SelectItem value="published">Published</SelectItem>
                  <SelectItem value="ended">Ended</SelectItem>
                  <SelectItem value="cancelled">Cancelled</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <div className="sm:col-span-2">
              <Field id="event-description" label="Description">
                <Textarea id="event-description"
                  value={form.description}
                  onChange={(e) =>
                    setForm({ ...form, description: e.target.value })
                  }
                  rows={4}
                />
              </Field>
            </div>
          </fieldset>

          {error && <p role="alert" className="mt-4 text-sm text-red-400">{error}</p>}

          <div className="mt-6 flex gap-3">
            <Button type="submit" disabled={saving}>
              {saving ? <LoadingSpinner label="Saving event" className="text-current" /> : editingId ? "Save changes" : "Create event"}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => setShowForm(false)}
            >
              Cancel
            </Button>
          </div>
        </form>
        </Card>
      )}

      {loadError && (
        <div role="alert" className="mt-8 rounded-3xl border border-red-400/30 bg-[#161616] p-6">
          <p className="text-sm text-red-300">{loadError}</p>
          <Button type="button" variant="outline" className="mt-4" onClick={loadEvents}>Try again</Button>
        </div>
      )}

      <AlertDialog.Root
        open={eventToDelete !== null}
        onOpenChange={(open) => {
          if (!open && !deletingId) setEventToDelete(null);
        }}
      >
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="fixed inset-0 z-[100] bg-black/75" />
          <AlertDialog.Content
            className="fixed left-1/2 top-1/2 z-[101] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-3xl border border-white/15 bg-[#161616] p-6 text-gdg-cream shadow-2xl sm:p-8"
            onEscapeKeyDown={(event) => { if (deletingId) event.preventDefault(); }}
            onCloseAutoFocus={(event) => {
              if (deleteTrigger.current?.isConnected) {
                event.preventDefault();
                deleteTrigger.current.focus();
              }
            }}
          >
            <AlertDialog.Title className="text-2xl font-bold">Delete event?</AlertDialog.Title>
            <AlertDialog.Description className="mt-3 break-words text-sm leading-relaxed text-white/70">
              Delete “{eventToDelete?.title}”? This permanently removes its registrations and check-ins.
              Issued certificates will no longer be linked to the event.
            </AlertDialog.Description>
            {deleteError && <p role="alert" className="mt-4 text-sm text-red-400">{deleteError}</p>}
            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <AlertDialog.Cancel asChild>
                <Button type="button" variant="outline" disabled={!!deletingId}>Cancel</Button>
              </AlertDialog.Cancel>
              <Button type="button" variant="destructive" disabled={!!deletingId} onClick={handleDelete}>
                {deletingId ? <LoadingSpinner label="Deleting event" className="text-current" /> : "Delete event"}
              </Button>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>

      <div className="mt-10 overflow-x-auto rounded-3xl border border-white/12">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b border-white/12 text-xs uppercase tracking-wide text-white/40">
            <tr>
              <th className="px-4 py-3">Title</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Starts</th>
              <th className="px-4 py-3">Registered</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td className="px-4 py-6 text-white/50" colSpan={5}>
                  <LoadingSpinner className="w-full py-6" label="Loading results" />
                </td>
              </tr>
            ) : loadError ? null : events.length === 0 ? (
              <tr>
                <td className="px-4 py-6 text-white/50" colSpan={5}>
                  No events yet.
                </td>
              </tr>
            ) : (
              events.map((event) => (
                <tr key={event.id} className="border-b border-white/6">
                  <td className="px-4 py-3 font-medium text-gdg-cream">
                    <Link
                      href={`/admin/events/${event.id}`}
                      className="hover:underline"
                    >
                      {event.title}
                    </Link>
                  </td>
                  <td className="px-4 py-3 capitalize text-white/70">
                    {event.status}
                  </td>
                  <td className="px-4 py-3 text-white/70">
                    {formatDate(event.starts_at)}
                  </td>
                  <td className="px-4 py-3 text-white/70">
                    {event.registered_count ?? 0}
                    {typeof event.capacity === "number" ? ` / ${event.capacity}` : ""}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => openEdit(event)}
                      className="text-xs font-semibold text-white/60 hover:text-white"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={(click) => {
                        deleteTrigger.current = click.currentTarget;
                        setDeleteError(null);
                        setEventToDelete(event);
                      }}
                      disabled={deletingId !== null || saving}
                      className="ml-4 text-xs font-semibold text-red-400 hover:text-red-300 disabled:opacity-50"
                    >
                      {deletingId === event.id ? <LoadingSpinner label="Deleting event" className="text-red-400" /> : "Delete"}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div>
      <Label htmlFor={id} className="mb-1.5 block text-xs font-medium text-white/70">
        {label}
      </Label>
      {children}
    </div>
  );
}
