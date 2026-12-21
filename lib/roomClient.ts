import type { RoomView } from "./room";

export function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (n) => n.toString(16).padStart(2, "0")).join(
    "",
  );
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}
export function deviceKey(key: string) {
  const storageKey = "omni.room." + key;
  const value = localStorage.getItem(storageKey) || newId();
  localStorage.setItem(storageKey, value);
  return value;
}
export class RoomError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
export async function exchange(
  id: string,
  token: string,
  client: string,
  action: string,
  params: object = {},
): Promise<RoomView> {
  const response = await fetch("/api/room", {
    method: "POST",
    credentials: "omit",
    cache: "no-store",
    signal: AbortSignal.timeout(7000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      id,
      token,
      client,
      event: newId(),
      action,
      ...params,
    }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result || typeof result !== "object")
    throw new RoomError(
      typeof result?.error === "string" && result.error
        ? result.error.slice(0, 220)
        : response.status === 403
          ? "Room access was denied. Check the room link or sign in again."
          : "The room did not return a valid response. Please retry.",
      response.status,
    );
  return result;
}
export function timeLabel(t: number) {
  if (!Number.isFinite(t) || t < 0) return "0:00";
  return Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");
}
export type YoutubePlayer = {
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  setVolume(volume: number): void;
  setPlaybackRate(rate: number): void;
  destroy(): void;
};
type API = {
  Player: new (element: HTMLElement, options: object) => YoutubePlayer;
};
declare global {
  interface Window {
    YT?: API;
    onYouTubeIframeAPIReady?: () => void;
  }
}
let script: Promise<API> | undefined;
export function youtubeAPI() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!script)
    script = new Promise<API>((resolve, reject) => {
      const tag = document.createElement("script");
      const fail = () => {
        script = undefined;
        tag.remove();
        reject(Error("Could not load YouTube. Open the original or skip."));
      };
      const timeout = setTimeout(fail, 12000);
      window.onYouTubeIframeAPIReady = () => {
        clearTimeout(timeout);
        resolve(window.YT!);
      };
      tag.onerror = () => {
        clearTimeout(timeout);
        fail();
      };
      tag.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(tag);
    });
  return script;
}
