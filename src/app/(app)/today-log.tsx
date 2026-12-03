"use client";

import Link from "next/link";
import { useState } from "react";
import { Sheet } from "@/components/sheet";
import { IconCamera, IconScale, IconShoe, IconSun } from "@/components/icons";

type Btn = { done: boolean; due: boolean; status: string; href?: string };

/** Today's four log buttons: Food, Body (weigh-in or Tanita), Check-in, Steps. Each shows a one-word status. */
export function TodayLog({ food, body, checkin, steps, day }: { food: Btn; body: Btn; checkin: Btn; steps: Btn; day: string }) {
  const [bodyOpen, setBodyOpen] = useState(false);
  return (
    <>
      <div className="qlog">
        <Link prefetch={false} href="/food/add" className="qb"><Circle hero {...food}><IconCamera size={26} /></Circle>Food<span className="qs">{food.status}</span></Link>
        <button type="button" className="qb" onClick={() => setBodyOpen(true)} aria-haspopup="dialog"><Circle {...body}><IconScale size={26} /></Circle>Body<span className={`qs${body.due ? " due" : ""}`}>{body.status}</span></button>
        <Link prefetch={false} href={checkin.href ?? "/checkin"} className="qb"><Circle {...checkin}><IconSun size={26} /></Circle>Check-in<span className={`qs${checkin.due ? " due" : ""}`}>{checkin.status}</span></Link>
        <Link prefetch={false} href="/steps" className="qb"><Circle {...steps}><IconShoe size={26} /></Circle>Steps<span className="qs">{steps.status}</span></Link>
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

function Circle({ hero, done, due, children }: { hero?: boolean; done: boolean; due: boolean; status?: string; children: React.ReactNode }) {
  return (
    <span className={`qc${hero ? " hero" : ""}${due ? " due" : ""}`}>
      {children}
      {done ? <span className="ok" aria-label="done">✓</span> : null}
    </span>
  );
}
