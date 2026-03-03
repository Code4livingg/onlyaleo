"use client";

interface StreamingPlayerProps {
  src: string | null;
}

export function StreamingPlayer({ src }: StreamingPlayerProps) {
  if (!src) {
    return <p>Unlock required before playback.</p>;
  }

  return <video controls preload="metadata" src={src} />;
}