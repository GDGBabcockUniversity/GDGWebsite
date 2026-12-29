"use client";

import { LoadingSpinner } from "@/components/ui/loading-spinner";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { TicketScanner } from "@/components/events/ticket-scanner";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import {
  checkInAttendee,
  fetchAttendees,
  type EventAttendee,
  type EventCheckIn,
} from "@/lib/events-service";

function formatDateTime(iso?: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-NG", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function CertPill({ status }: { status?: EventAttendee["certificate_status"] }) {
  if (!status) return <span className="text-white/30">—</span>;
  const styles: Record<string, string> = {
    issued: "bg-green-500/15 text-green-400",
    pending: "bg-yellow-500/15 text-yellow-400",
    failed: "bg-red-500/15 text-red-400",
  };
  return (
    <span
      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${styles[status] || ""}`}
    >
      {status}
    </span>
  );
}

export default function AdminEventRosterPage() {
  const { id } = useParams<{ id: string }>();
  const [attendees, setAttendees] = useState<EventAttendee[]>([]);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<string | null>(null);
  const [rosterError, setRosterError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<EventCheckIn | null>(null);
  const [code, setCode] = useState("");
  const [scanning, setScanning] = useState(false);
  const inFlight = useRef(false);

  const loadAttendees = useCallback(async () => {
    setLoading(true);
    setRosterError(null);
    try {
      setAttendees(await fetchAttendees(id));
    } catch (error) {
      setRosterError(error instanceof Error ? error.message : "Could not load the roster");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadAttendees();
  }, [loadAttendees]);

  const handleCheckIn = useCallback(async (
    identifier: { user_id: string } | { ticket_code: string }
  ) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending("user_id" in identifier ? identifier.user_id : "ticket");
    setError(null);
    setResult(null);
    setScanning(false);
    try {
      const checkedIn = await checkInAttendee(id, identifier);
      setResult(checkedIn);
      if ("ticket_code" in identifier) setCode("");
      await loadAttendees();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Failed to check in attendee");
    } finally {
      inFlight.current = false;
      setPending(null);
    }
  }, [id, loadAttendees]);

  const submitCode = useCallback((value: string) => {
    const normalized = value.trim().toLowerCase();
    if (!/^(?:[a-hj-np-z2-9]{6}|[a-f0-9]{32})$/i.test(normalized)) {
      setResult(null);
      setError("Enter the 6-character ticket ID or the original ticket code.");
      return;
    }
    void handleCheckIn({ ticket_code: normalized });
  }, [handleCheckIn]);

  const cameraError = useCallback((message: string) => {
    setScanning(false);
    setError(message);
  }, []);

  return (
    <>
      <div className="mt-8">
        <Link href="/admin" className="text-sm text-white/50 hover:text-white">
          ← Back to events
        </Link>
      </div>
      <h1 className="mt-4 text-3xl font-bold text-gdg-cream">Attendee roster</h1>

      <section className="mt-6 rounded-3xl border border-white/12 bg-[#161616] p-5 sm:p-6" aria-labelledby="ticket-check-in">
        <h2 id="ticket-check-in" className="text-xl font-semibold">Ticket check-in</h2>
        <Button
          className="mt-4"
          variant="outline"
          disabled={!!pending}
          onClick={() => {
            setError(null);
            setScanning(!scanning);
          }}
        >
          {scanning ? "Stop camera" : "Scan QR code"}
        </Button>
        {scanning && <TicketScanner onScan={submitCode} onError={cameraError} />}
        <form
          className="mt-4 flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            submitCode(code);
          }}
        >
          <label className="min-w-0 grow text-sm">
            Ticket code
            <input
              value={code}
              onChange={(event) => setCode(event.target.value)}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              required
              className="mt-1 block w-full rounded-lg border border-white/20 bg-transparent p-2 font-mono"
            />
          </label>
          <Button type="submit" disabled={!!pending}>
            {pending === "ticket" ? <LoadingSpinner label="Checking in" className="text-current" /> : "Check in"}
          </Button>
        </form>
        {error && <p role="alert" className="mt-4 text-sm text-red-400">{error}</p>}
        {result && (
          <p role="status" className="mt-4 text-sm text-green-400">
            {result.already_checked_in ? "Already checked in" : "Checked in"}
            {result.attendee_name && ` · ${result.attendee_name} · ${formatDateTime(result.checked_in_at)}`}
          </p>
        )}
      </section>

      {rosterError && (
        <div className="mt-4">
          <p role="alert" className="text-sm text-red-400">{rosterError}</p>
          <Button variant="outline" onClick={loadAttendees}>Retry roster</Button>
        </div>
      )}

      <div className="mt-8 overflow-x-auto rounded-3xl border border-white/12">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-white/12 text-xs uppercase tracking-wide text-white/40">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Email</th>
              <th className="px-4 py-3">Matric no.</th>
              <th className="px-4 py-3">Registered</th>
              <th className="px-4 py-3">Checked in</th>
              <th className="px-4 py-3">Certificate</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td className="px-4 py-6 text-white/50" colSpan={7}>
                  <LoadingSpinner className="w-full py-6" label="Loading results" />
                </td>
              </tr>
            ) : rosterError ? null : attendees.length === 0 ? (
              <tr>
                <td className="px-4 py-6 text-white/50" colSpan={7}>
                  No registrations yet.
                </td>
              </tr>
            ) : (
              attendees.map((attendee) => {
                const isCheckedIn = !!attendee.checked_in_at;
                const certIssued = attendee.certificate_status === "issued";
                const busy = pending === attendee.user_id;
                return (
                  <tr key={attendee.user_id} className="border-b border-white/6">
                    <td className="px-4 py-3 font-medium text-gdg-cream">
                      {attendee.full_name}
                    </td>
                    <td className="px-4 py-3 text-white/70">{attendee.email}</td>
                    <td className="px-4 py-3 text-white/70">
                      {attendee.matric_no || "—"}
                    </td>
                    <td className="px-4 py-3 text-white/70">
                      {formatDateTime(attendee.registered_at)}
                    </td>
                    <td className="px-4 py-3 text-white/70">
                      {formatDateTime(attendee.checked_in_at)}
                    </td>
                    <td className="px-4 py-3">
                      <CertPill status={attendee.certificate_status} />
                      {attendee.certificate_url && (
                        <a
                          href={attendee.certificate_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ml-2 text-xs text-white/50 hover:text-white hover:underline"
                        >
                          Download
                        </a>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => handleCheckIn({ user_id: attendee.user_id })}
                        disabled={!!pending || (isCheckedIn && certIssued)}
                        className="rounded-full border border-white/20 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {busy
                          ? <LoadingSpinner label="Checking in" className="text-current" />
                          : isCheckedIn && !certIssued
                            ? "Retry cert"
                            : isCheckedIn
                              ? "Checked in"
                              : "Check in"}
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
