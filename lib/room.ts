export type Scope = "guest" | "remote" | "audience";
export type Track = {
  id: string;
  title: string;
  sample?: number;
  youtube?: string;
  video?: boolean;
};
export type SongRequest = {
  id: string;
  title: string;
  message: string;
  status: "waiting" | "approved" | "declined";
  client: string;
  time: number;
};
export type RoomView = {
  version: number;
  role: Scope | "host";
  title: string;
  playing: boolean;
  online: boolean;
  revision: number;
  pending: boolean;
  bands: number[];
  cooldown: number;
  wait: number;
  tracks: Track[];
  active: string;
  queue: string[];
  requests: SongRequest[];
  guest?: string;
  remote?: string;
  audience?: string;
};
