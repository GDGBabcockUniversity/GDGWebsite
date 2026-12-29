"use client";

import { LoadingSpinner } from "@/components/ui/loading-spinner";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { QRCodeSVG } from "qrcode.react";
import { useAuth } from "@/components/auth-provider";
import LoginModal from "@/components/login-modal";
import {
  cancelRegistration,
  fetchMyRegistration,
  registerForEvent,
  type EventRegistration,
} from "@/lib/events-service";
import { Button } from "@/components/ui/button";

interface RegisterButtonProps {
  eventId: string;
  capacityFull: boolean;
  startsAt: string;
  published: boolean;
}

export function RegisterButton(props: RegisterButtonProps) {
  const { isAuthenticated, loading, user } = useAuth();
  const [loginOpen, setLoginOpen] = useState(false);
  useEffect(() => {
    if (isAuthenticated) setLoginOpen(false);
  }, [isAuthenticated]);

  const closed = !props.published || Date.now() >= Date.parse(props.startsAt);

  if (isAuthenticated && user) {
    return <EventTicket key={`${props.eventId}:${user.id}`} {...props} />;
  }

  return (
    <>
      {loading && !loginOpen ? (
        <LoadingSpinner label="Loading registration" className="min-h-12 w-full sm:w-auto" />
      ) : (
        <>
          {closed && <p className="mb-3 text-white/70">Registration is closed.</p>}
          {!closed && props.capacityFull && <p className="mb-3 text-white/70">Event is sold out.</p>}
          <Button size="lg" onClick={() => setLoginOpen(true)}>
            {closed ? "Sign in to view your ticket" : "Sign in to get a free ticket"}
          </Button>
        </>
      )}
      <LoginModal isOpen={loginOpen} onClose={() => setLoginOpen(false)} stayOnPage />
    </>
  );
}

function EventTicket({ eventId, capacityFull, startsAt, published }: RegisterButtonProps) {
  const [registration, setRegistration] = useState<EventRegistration | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [soldOut, setSoldOut] = useState(capacityFull);
  const [message, setMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const closed = !published || Date.now() >= Date.parse(startsAt);

  useEffect(() => {
    setRegistration(null);
    setMessage(null);
    setCopied(false);
    setLoadFailed(false);
    setLoading(true);

    let active = true;
    fetchMyRegistration(eventId)
      .then((current) => {
        if (active) setRegistration(current);
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [eventId, attempt]);

  async function updateRegistration(action: "register" | "cancel") {
    setBusy(true);
    setMessage(null);
    setCopied(false);
    try {
      if (action === "cancel") {
        await cancelRegistration(eventId);
        setRegistration(null);
        setSoldOut(false);
      } else {
        const { registration: ticket, email_status } = await registerForEvent(eventId);
        setRegistration(ticket);
        if (email_status === "queued") toast.success("Ticket email queued");
        if (email_status === "failed" || email_status === "skipped") {
          toast.warning("Your ticket is ready. We couldn’t send the email.", {
            description: "You can still use the QR code below.",
          });
        }
        setSoldOut(false);
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Could not update your registration";
      if (error instanceof Error && "code" in error && error.code === "EVENT_FULL") {
        setSoldOut(true);
        toast.error("Event is sold out", { description: "All available tickets have been claimed." });
      } else {
        setMessage(detail);
      }
    } finally {
      setBusy(false);
    }
  }

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      setMessage("Select the ticket code to copy it.");
    }
  }

  if (loading) {
    return <LoadingSpinner label="Loading registration" className="min-h-12 w-full sm:w-auto" />;
  }

  if (loadFailed) {
    return (
      <div>
        <p role="alert">Your registration could not be loaded.</p>
        <Button variant="outline" onClick={() => setAttempt((current) => current + 1)}>Try again</Button>
      </div>
    );
  }

  const ticketCode = registration?.ticket_code;
  return (
    <div>
      {registration ? (
        <>
          {registration.checked_in_at ? (
            <p role="status" className="font-semibold text-green-400">Checked in</p>
          ) : registration.status === "waitlisted" ? (
            <p role="status">You’re on the waitlist.</p>
          ) : ticketCode ? (
            <div className="mb-5 rounded-3xl border border-white/15 p-5 sm:p-6">
              <h2 className="text-xl font-semibold text-gdg-cream">Your ticket</h2>
              <p className="mt-2 text-sm text-white/70">Show this QR code at check-in.</p>
              <QRCodeSVG
                className="my-4 h-auto max-w-full rounded-md"
                value={ticketCode}
                size={192}
                marginSize={4}
                title="Ticket QR code"
              />
              <code className="block select-all break-all text-sm">{registration.ticket_id || ticketCode}</code>
              <Button className="mt-3" variant="outline" onClick={() => copyCode(registration.ticket_id || ticketCode)}>
                Copy ticket code
              </Button>
              {copied && <p role="status" className="mt-2 text-sm">Ticket code copied.</p>}
            </div>
          ) : (
            <p role="status" className="mb-3">You’re registered. Your ticket is currently unavailable.</p>
          )}
          {!registration.checked_in_at && (
            <Button variant="outline" disabled={busy} onClick={() => updateRegistration("cancel")}>
              {busy ? <LoadingSpinner label="Cancelling registration" className="text-current" /> : "Cancel registration"}
            </Button>
          )}
        </>
      ) : closed ? (
        <p role="status">Registration is closed.</p>
      ) : (
        <>
          {soldOut && <p role="status" className="mb-3 text-white/70">Event is sold out.</p>}
          <Button size="lg" disabled={busy} onClick={() => updateRegistration("register")}>
            {busy ? <LoadingSpinner label="Requesting ticket" className="text-current" /> : soldOut ? "Check for an available ticket" : "Get free ticket"}
          </Button>
        </>
      )}
      {message && <p role="alert" className="mt-2 text-sm text-red-400">{message}</p>}
    </div>
  );
}
