"use client";

import Link from "next/link";
import { useState } from "react";
import { Sheet } from "@/components/sheet";
import { IconCamera, IconScale, IconSun } from "@/components/icons";

type Btn = { done: boolean; due: boolean; status: string; href?: string };

/** Today's two quick logs: Check-in and Body (weigh-in or Tanita). Food lives on the Log button; steps have their own bar. */
export function TodayLog({ body, checkin, day }: { body: Btn; checkin: Btn; day: string }) {
  const [bodyOpen, setBodyOpen] = useState(false);
  return (
    <>
      <div className="qlog" style={{ justifyContent: "space-evenly" }}>
        <Link prefetch={false} href={checkin.href ?? "/checkin"} className="qb"><Circle {...checkin}><IconSun size={26} /></Circle>Check-in<span className={`qs${checkin.due ? " due" : ""}`}>{checkin.status}</span></Link>
        <button type="button" className="qb" onClick={() => setBodyOpen(true)} aria-haspopup="dialog"><Circle {...body}><IconScale size={26} /></Circle>Body<span className={`qs${body.due ? " due" : ""}`}>{body.status}</span></button>
      </div>
      {bodyOpen ? (
        <Sheet title="Body" onClose={() => setBodyOpen(false)}>
          <div className="navlist">
            <Link prefetch={false} href="/progress/body#weigh-in" className="navbtn" onClick={() => setBodyOpen(false)}>
              <IconScale size={24} />
              <span style={{ flex: 1 }}><span className="t" style={{ display: "block" }}>Weigh-in</span><span className="s" style={{ display: "block" }}>Type your weight{body.due ? " · due today" : ""}</span></span>
            </Link>
            <Link prefetch={false} href="/progress/scan" className="navbtn" onClick={() => setBodyOpen(false)}>
              <IconCamera size={24} />
              <span style={{ flex: 1 }}><span className="t" style={{ display: "block" }}>Tanita scan</span><span className="s" style={{ display: "block" }}>Photos of the screen{day ? ` · last ${day}` : ""}</span></span>
            </Link>
          </div>
        </Sheet>
      ) : null}
    </>
  );
}

function Circle({ done, due, children }: { done: boolean; due: boolean; status?: string; children: React.ReactNode }) {
  return (
    <span className={`qc${due ? " due" : ""}`}>
      {children}
      {done ? <span className="ok" aria-label="done">✓</span> : null}
    </span>
  );
}
