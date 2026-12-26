// Live status, rider position and ETA of one order, over Server-Sent Events.
// Used by the customer screen.
"use client";

import { useEffect, useState } from "react";
import { API_URL, apiRequest } from "../lib/api";

type Snapshot = {
  status: string;
  rider_location: { lat: number; lng: number } | null;
  eta_seconds: number | null;
};

function useTracking(orderId: string, token: string): Snapshot | null {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  useEffect(() => {
    let source: EventSource | null = null;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;

    async function connect(): Promise<void> {
      try {
        // A fresh tracking token each time: the old one expires after 10 minutes.
        const order = await apiRequest<{ track_token: string }>(`/api/orders/${orderId}`, token);
        if (stopped) return;
        source = new EventSource(
          `${API_URL}/api/orders/${orderId}/track?token=${order.track_token}`,
        );
        source.onmessage = (event) => setSnapshot(JSON.parse(event.data) as Snapshot);
        // EventSource would retry with the same token, so we close it and start over.
        source.onerror = () => retry();
      } catch {
        retry();
      }
    }
    function retry(): void {
      source?.close();
      clearTimeout(timer);
      if (!stopped) timer = setTimeout(connect, 3000);
    }

    connect();
    // Leaving the page closes the stream, so the server can free it.
    return () => {
      stopped = true;
      source?.close();
      clearTimeout(timer);
    };
  }, [orderId, token]);
  return snapshot;
}

export default function Tracking({ orderId, token }: { orderId: string; token: string }) {
  const snapshot = useTracking(orderId, token);
  if (snapshot === null) return <p>Connecting…</p>;
  const { status, rider_location, eta_seconds } = snapshot;
  return (
    <div>
      <p className="status">{status.replace("_", " ").toLowerCase()}</p>
      {eta_seconds !== null && <p>About {Math.ceil(eta_seconds / 60)} minutes at real city speed</p>}
      {rider_location && (
        <p className="quiet">
          Rider at {rider_location.lat.toFixed(4)}, {rider_location.lng.toFixed(4)}
        </p>
      )}
    </div>
  );
}
