import { useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, X } from "lucide-react";

async function readQr(source: CanvasImageSource, width: number, height: number, maxEdge: number) {
  const { default: decode } = await import("jsqr");
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Image reading unavailable");
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return decode(pixels.data, pixels.width, pixels.height, { inversionAttempts: "dontInvert" })?.data;
}

/** The camera runs only while the preview is open. No frames are stored or sent. */
function CameraView({ onResult, onStop }: {
  onResult: (text: string) => void;
  onStop: (error?: string) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [live, setLive] = useState(false);
  const callbacks = useRef({ onResult, onStop });
  callbacks.current = { onResult, onStop };
  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | undefined;
    let timer = 0;
    const preview = video.current!;
    const release = () => stream?.getTracks().forEach(t => t.stop());
    const fail = () => {
      if (!cancelled) callbacks.current.onStop("Camera unavailable. Use a QR image or enter the guest ID.");
    };
    async function scan() {
      if (cancelled) return;
      if (preview.readyState >= 2) {
        const code = await readQr(preview, preview.videoWidth, preview.videoHeight, 720);
        if (cancelled) return;
        if (code) return callbacks.current.onResult(code);
      }
      timer = window.setTimeout(() => void scan().catch(fail), 250);
    }
    async function start() {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      if (cancelled) return release();
      preview.srcObject = stream;
      await preview.play();
      if (!cancelled) { setLive(true); await scan(); }
    }
    void start().catch(fail);
    return () => { cancelled = true; clearTimeout(timer); release(); preview.srcObject = null; };
  }, []);

  return <div className="arrival-camera">
    <video muted playsInline aria-label="Invitation camera" ref={video}/>
    <p>{live ? "Centre a single QR code in the frame." : "Waiting for camera access…"}</p>
    <button type="button" className="btn btn-secondary" onClick={() => onStop()}>
      <X size={16} aria-hidden/> Stop camera
    </button>
  </div>;
}

export function InvitationReader({ onResult, onError, onStart }: {
  onResult: (raw: string) => void;
  onError: (message: string) => void;
  onStart: () => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [camera, setCamera] = useState(false);
  const [reading, setReading] = useState(false);

  async function image(file: File) {
    onStart();
    if (file.size > 10 * 1024 ** 2 || !/^image\/(png|jpeg|webp)$/.test(file.type)) {
      return onError("Choose a PNG, JPEG or WebP image up to 10 MB.");
    }
    setReading(true);
    try {
      const bitmap = await createImageBitmap(file);
      try {
        const result = await readQr(bitmap, bitmap.width, bitmap.height, 1500);
        if (result) onResult(result);
        else onError("No QR code found. Crop the image or enter the guest ID.");
      } finally { bitmap.close(); }
    } catch {
      onError("Unable to read this picture. Try a different image or enter the guest ID.");
    } finally { setReading(false); }
  }

  return camera ? <CameraView onResult={raw => { setCamera(false); onResult(raw); }}
    onStop={error => { setCamera(false); if (error) onError(error); }}/> :
    <div className="arrival-scans">
      <button type="button" className="btn btn-secondary" disabled={reading}
        onClick={() => { onStart(); setCamera(true); }}><Camera size={17} aria-hidden/> Scan QR</button>
      <button type="button" className="btn btn-secondary" disabled={reading}
        onClick={() => fileInput.current?.click()}><ImagePlus size={17} aria-hidden/> {reading ? "Reading…" : "QR image"}</button>
      <input hidden type="file" ref={fileInput} aria-label="Invitation QR image"
        accept="image/png,image/jpeg,image/webp" onChange={e => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void image(file);
        }}/>
    </div>;
}
