"use client";
import { useEffect, useState, type ReactNode } from "react";
import { db, headers } from "../lib/host";
import { guest } from "../lib/guest";
import "./access.css";

function Filaments() {
  return <svg className="gate-art" viewBox="-360 -220 720 440" aria-hidden="true">
    <defs>
      <linearGradient id="thread" x2="1" y2=".28">
        {["#3844fc","#558aff","#ceffff","#137cff","#4741ff","#87faff","#327aff"].map((color,i)=>
          <stop key={color} offset={i/6} stopColor={color}/>)}
      </linearGradient>
    </defs>
    <g transform="rotate(-17)" fill="none" stroke="url(#thread)">
      {Array.from({length:76},(_,i)=>{
        const a=i/75*2-1;
        const d=Array.from({length:181},(_,j)=>{
          const t=j*Math.PI/90;
          const x=260*Math.sin(t)+a*42*Math.sin(3*t+.65);
          const y=113*Math.sin(2*t)+a*49*Math.cos(t+.3);
          return (j?"L":"M")+x.toFixed(1)+" "+y.toFixed(1);
        }).join("");
        return <path key={i} d={d} strokeWidth={i%15===0?1.5:.85} opacity={.72+.25*a}/>;
      })}
    </g>
  </svg>
}
export default function Access({ children }: { children: ReactNode }) {
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState("");
  const [visible,setVisible]=useState(false);
  async function authorized(){
    if(!(await db().auth.getSession()).data.session)return false;
    const h=await headers();
    return !!h.Authorization && (await fetch("/api/generate",{headers:h,signal:AbortSignal.timeout(12000)})).ok;
  }
  useEffect(()=>{
    let live=true;
    authorized().then(ok=>{if(live)setReady(ok)}).catch(()=>{if(live)setError("Couldn’t check your session. Try signing in again.")}).finally(()=>{if(live)setBusy(false)});
    return ()=>{live=false};
  },[]);
  if(ready)return children;
  return <main className="air-gate">
    <section className="gate-stage">
      <div className="gate-brand">OmniCanvas</div>
      <Filaments/>
      <div className="gate-caption">One infinite canvas.<small>Turn a prompt into an interactive workspace.</small></div>
    </section>
    <section className="gate-body">
      <form onSubmit={async e=>{
        e.preventDefault();
        if(busy)return;
        const form=new FormData(e.currentTarget);
        setBusy(true); setError("");
        try {
          const result=await db().auth.signInWithPassword({email:String(form.get("email")).trim(),password:String(form.get("password"))});
          if(result.error)setError("Couldn’t sign in. Check your email and password.");
          else if(await authorized())setReady(true);
          else setError("This account doesn’t have workspace access.");
        }catch{setError("Connection interrupted. Please try again.")}
        finally{setBusy(false)}
      }}>
        <h1>Welcome back</h1>
        <p>Sign in to your OmniCanvas workspace.</p>
        <label htmlFor="gate-email">Email</label>
        <input id="gate-email" name="email" type="email" placeholder="you@example.com" autoComplete="username" required/>
        <label htmlFor="gate-pass">Password</label>
        <div className="gate-pass"><input id="gate-pass" name="password" type={visible?"text":"password"} placeholder="Enter your password" autoComplete="current-password" required/>
          <button type="button" aria-label={visible?"Hide password":"Show password"} onClick={()=>setVisible(!visible)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/>{visible&&<path d="M3 3L21 21"/>}</svg>
          </button>
        </div>
        {error&&<div role="alert">{error}</div>}
        <button className="gate-login" disabled={busy}>{busy?"Connecting…":"Sign in"} <span aria-hidden="true">→</span></button>
        <div className="gate-or">or</div>
        <button type="button" className="gate-guest" disabled={busy} onClick={()=>{guest.active=true;setReady(true)}}>Continue With Guest</button>
        <small>Guest work stays in this browser. Up to 6 AI requests per day per network, subject to shared limits. Prompts and selected layouts go to Gemini or Groq.</small>
      </form>
    </section>
  </main>
}
