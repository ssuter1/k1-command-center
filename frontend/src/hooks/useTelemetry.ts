import { useEffect, useState } from "react";

export interface TelemetryPacket {
  health: {
    connected: boolean;
    stale: boolean;
    sample_age_seconds: number | null;
    samples_received: number;
    reconnects: number;
    last_error: string | null;
  };
  telemetry: {
    timestamp: number;
    received_at: number;
    eventtime: number;
    status: Record<string, any>;
    firmware?: {
      creality?: string;
      hardware?: string;
      camera?: string;
      camera_vendor?: string;
      os?: string;
      kernel?: string;
    };
    print_metadata?: {
      filename?: string;
      estimated_seconds?: number | null;
      thumbnail?: {
        width: number;
        height: number;
        mime: string;
        base64: string;
      } | null;
    };
  } | null;
}

export function useTelemetry() {
  const [packet, setPacket] =
    useState<TelemetryPacket | null>(null);

  const [transport, setTransport] =
    useState(false);

  const [lastMessage, setLastMessage] =
    useState(0);

  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    let socket: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout>;
    let stopped = false;
    let delay = 1000;

    function connect() {
      if (stopped) return;

      const protocol =
        location.protocol === "https:" ? "wss:" : "ws:";

      socket = new WebSocket(
        `${protocol}//${location.host}/ws/telemetry`
      );

      socket.onopen = () => {
        setTransport(true);
        delay = 1000;
      };

      socket.onmessage = event => {
        try {
          const data = JSON.parse(event.data);
          if (data.health) {
            setPacket(data);
            setLastMessage(Date.now());
          }
        } catch {
          console.warn("Invalid telemetry message");
        }
      };

      socket.onerror = () => socket?.close();

      socket.onclose = () => {
        setTransport(false);

        if (!stopped) {
          retry = setTimeout(connect, delay);
          delay = Math.min(delay * 2, 15000);
        }
      };
    }

    connect();

    const clock = setInterval(
      () => setNow(Date.now()), 1000
    );

    return () => {
      stopped = true;
      clearTimeout(retry);
      clearInterval(clock);
      socket?.close();
    };
  }, []);

  const stale =
    !transport ||
    !packet ||
    packet.health.stale ||
    now - lastMessage > 5000;

  return { packet, transport, stale };
}
