"use client";
import {product} from "../../lib/air";
import { useEffect, useState } from "react";
import Room from "../../components/Room";
import css from "../../components/Room.module.css";
import { deviceKey } from "../../lib/roomClient";

export default function RoomPage() {
  const [session, open] = useState<{ id: string; token?: string }>();
  const [remote, show] = useState(false);
  useEffect(() => {
    function read() {
      const hash = window.location.hash.slice(1);
      const [id, token] = hash.split(".");
      if (hash) open({ id, token: token || "invalid" });
      else open({ id: deviceKey("solo") });
    }
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  return (
    <main className={css.standalone}>
      <div className={css.sheet}>
        <h1>
          {product} <span>Listening room</span>
        </h1>
        {session && (
          <Room
            key={session.token || session.id}
            id={session.id}
            remote={false}
            invitation={session.token}
            query=""
            detach={() => show(true)}
          />
        )}
      </div>
      {session && remote && !session.token && (
        <div className={css.sheet}>
          <button onClick={() => show(false)}>Close remote</button>
          <Room id={session.id} remote query="" detach={() => show(false)} />
        </div>
      )}
    </main>
  );
}
