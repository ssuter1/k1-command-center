import { useState, useRef } from "react";
import {
  Video, Camera, Maximize,
  EyeOff, Eye, RefreshCw
} from "lucide-react";

export default function LiveCamera() {
  const [visible, setVisible] = useState(true);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const frame = useRef<HTMLDivElement>(null);

  function reconnect() {
    setFailed(false);
    setRevision(v => v + 1);
  }

  return (
    <section className="panel camera-panel">
      <div className="panel-heading">
        <h2><Video size={18} /> Live camera</h2>

        <div className="camera-controls">
          <button
            title="Reconnect camera"
            onClick={reconnect}
          >
            <RefreshCw size={16} />
          </button>

          <button
            title="Open snapshot"
            onClick={() => window.open(
              "/camera/snapshot", "_blank", "noopener"
            )}
          >
            <Camera size={16} />
          </button>

          <button
            title="Fullscreen"
            onClick={() => {
              frame.current?.requestFullscreen()
                .catch(() => {});
            }}
          >
            <Maximize size={16} />
          </button>

          <button
            title={visible ? "Hide camera" : "Show camera"}
            onClick={() => {
              setVisible(v => !v);
              reconnect();
            }}
          >
            {visible
              ? <EyeOff size={16} />
              : <Eye size={16} />}
          </button>
        </div>
      </div>

      <div className="camera-frame" ref={frame}>
        {visible && !failed ? (
          <img
            src={`/camera/stream?v=${revision}`}
            alt="Live K1 Max build chamber"
            onError={() => setFailed(true)}
          />
        ) : (
          <div className="camera-placeholder">
            <Video size={36} />
            <span>
              {visible ? "Camera unavailable" : "Camera hidden"}
            </span>
            <button onClick={() => {
              setVisible(true);
              reconnect();
            }}>
              {visible ? "Reconnect" : "Show camera"}
            </button>
          </div>
        )}
      </div>

      <div className="camera-footer">
        <span className="muted">
          K1 Max build chamber
        </span>
        <span className="muted">
          {visible && !failed
            ? "MJPEG · 1280 × 720"
            : "Stream inactive"}
        </span>
      </div>
    </section>
  );
}
