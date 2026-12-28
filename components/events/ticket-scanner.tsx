"use client";

import { useEffect, useRef } from "react";
import type { IScannerControls } from "@zxing/browser";

interface TicketScannerProps {
  onScan: (code: string) => void;
  onError: (message: string) => void;
}

export function TicketScanner({ onScan, onError }: TicketScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let active = true;
    let controls: IScannerControls | undefined;
    let stream: MediaStream | undefined;

    function stop() {
      controls?.stop();
      stream?.getTracks().forEach((track) => track.stop());
    }

    async function start(preview: HTMLVideoElement) {
      try {
        const { BrowserQRCodeReader } = await import("@zxing/browser");
        if (!active) return;
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (!active) {
          stop();
          return;
        }
        const reader = new BrowserQRCodeReader();
        controls = await reader.decodeFromStream(stream, preview, (result, _, scanner) => {
          if (!active || !result || !/^[a-f0-9]{32}$/i.test(result.getText())) return;
          active = false;
          scanner.stop();
          onScan(result.getText());
        });
        if (!active) stop();
      } catch {
        stop();
        if (active) onError("Camera unavailable. Enter the ticket code below.");
      }
    }

    void start(video);
    return () => {
      active = false;
      stop();
    };
  }, [onScan, onError]);

  return (
    <video
      ref={videoRef}
      muted
      playsInline
      aria-label="Ticket scanner camera preview"
      className="mt-4 aspect-video w-full max-w-sm rounded-xl bg-black object-cover"
    />
  );
}
