import { BackHeader, NavRow, SectionLabel } from "@/components/ui";
import { WEIGH_LABEL } from "@/lib/weigh";
import { IconChevron } from "@/components/icons";
import { displayName, getContext } from "@/lib/data";
import { signOut } from "@/app/actions/auth";
import { PrefToggle, UnitsToggle } from "./toggles";
import { PushSettings } from "./push-settings";
import { AppearanceSetting } from "./appearance";
import { breakLabel, getBreaks } from "@/lib/breaks";
import { fmtDate } from "@/lib/dates";

export default async function SettingsPage() {
  const { supabase, user, profile, units, today } = await getContext();
  const [{ data: hh }, { data: members }, breaks, { data: garmin }, { data: stackRows }] = await Promise.all([
    profile.household_id ? supabase.from("households").select("name, invite_code").eq("id", profile.household_id).single() : Promise.resolve({ data: null }),
    supabase.from("profiles").select("id, display_name").neq("id", user.id),
    getBreaks(supabase),
    supabase.from("garmin_links").select("last_sync_at").eq("user_id", user.id).maybeSingle(),
    supabase.from("stack_items").select("id").is("stopped_on", null),
  ]);
  const stackCount = (stackRows ?? []).length;
  const upcoming = breaks.filter((b) => b.end_date >= today);
  const breakLine = upcoming.length
    ? `${breakLabel(upcoming[0])}: ${fmtDate(upcoming[0].start_date)} to ${fmtDate(upcoming[0].end_date)}${upcoming.length > 1 ? ` (+${upcoming.length - 1} more)` : ""}`
    : "Set dates you'll be away";
  const name = displayName(profile, user.email);
  const others = (members ?? []) as { id: string; display_name: string | null }[];
  const phase = profile.phase ? profile.phase[0].toUpperCase() + profile.phase.slice(1) : null;

  return (
    <main className="screen" style={{ gap: 20 }}>
      <BackHeader href="/" label="Today" title="Settings" />

      <div className="navlist">
        <NavRow href="/settings/profile" title="Profile & goals"
          sub={[phase, profile.target_kcal ? `${profile.target_kcal.toLocaleString("en-US")} kcal target` : null, profile.burn_kcal ? `burn ${profile.burn_kcal.toLocaleString("en-US")}` : null].filter(Boolean).join(" · ") || name} />
        <NavRow href="/mind/stack" title="Supplements & meds" sub={stackCount ? `${stackCount} active: edit doses, timing, stop or add` : "Add what you take"} />
        <NavRow href="/settings/breaks" title="Holiday mode" sub={breakLine} />
        <NavRow href="/settings/garmin" title="Garmin" sub={garmin ? "Connected: steps, sleep and calories sync hourly" : "Optional: pull in steps, sleep and calories"} />
      </div>

      <div className="card clip">
        <div className="row" style={{ minHeight: 56, justifyContent: "space-between" }}>
          <p style={{ fontSize: 16, fontWeight: 600 }}>Units</p>
          <UnitsToggle units={units} />
        </div>
        <AppearanceSetting />
      </div>

      <div>
        <SectionLabel>Notifications</SectionLabel>
        <div className="card clip">
          <PushSettings />
          <div className="row" style={{ minHeight: 56, justifyContent: "space-between" }}>
            <div><p style={{ fontSize: 16, fontWeight: 600 }}>Morning check-in</p><p className="cap">Every morning at {profile.sleep_time?.slice(0, 5) ?? "08:45"}</p></div>
            <PrefToggle field="notify_sleep" on={profile.notify_sleep ?? true} label="Morning check-in reminder" />
          </div>
          <div className="row" style={{ minHeight: 56, justifyContent: "space-between" }}>
            <div><p style={{ fontSize: 16, fontWeight: 600 }}>Evening check-in</p><p className="cap">Every evening at {profile.evening_time?.slice(0, 5) ?? "21:00"}</p></div>
            <PrefToggle field="notify_evening" on={profile.notify_evening ?? true} label="Evening check-in reminder" />
          </div>
          <div className="row" style={{ minHeight: 56, justifyContent: "space-between" }}>
            <div><p style={{ fontSize: 16, fontWeight: 600 }}>Weigh-ins</p><p className="cap">{WEIGH_LABEL} at {profile.weigh_in_time?.slice(0, 5) ?? "08:45"}</p></div>
            <PrefToggle field="notify_weigh_in" on={profile.notify_weigh_in} label="Weigh-in reminders" />
          </div>
          <div className="row" style={{ minHeight: 56, justifyContent: "space-between" }}>
            <div><p style={{ fontSize: 16, fontWeight: 600 }}>Workout day</p><p className="cap">Split days at {profile.workout_time?.slice(0, 5) ?? "08:00"}</p></div>
            <PrefToggle field="notify_workout" on={profile.notify_workout} label="Workout day reminder" />
          </div>
        </div>
        <p className="cap" style={{ marginTop: 8, lineHeight: 1.45 }}>Check-in and weigh-in reminders skip themselves if you have already logged. Workout-day reminders are coming soon.</p>
      </div>

      <div>
        <SectionLabel>Data &amp; household</SectionLabel>
        <div className="card clip">
          <a href="/settings/export" className="row" style={{ minHeight: 56, justifyContent: "space-between" }} download>
            <p style={{ fontSize: 16, fontWeight: 600 }}>Export my data</p><IconChevron />
          </a>
          <details className="row" style={{ display: "block" }}>
            <summary style={{ listStyle: "none", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", minHeight: 32 }}>
              <span style={{ fontSize: 16, fontWeight: 600 }}>Manage household</span>
              <span style={{ fontSize: 15, color: "var(--muted)" }}>{others.length ? `${others.length} other login${others.length > 1 ? "s" : ""}` : "Just you"}</span>
            </summary>
            <div style={{ marginTop: 10, display: "grid", gap: 6 }}>
              {others.map((m) => <p key={m.id} className="cap">• {m.display_name ?? "Member"}</p>)}
              <p className="cap" style={{ lineHeight: 1.45 }}>
                To add someone, have them create an account and enter this invite code: <b className="num" style={{ color: "var(--navy)", letterSpacing: ".08em" }}>{hh?.invite_code ?? "–"}</b>. They get their own private data.
              </p>
            </div>
          </details>
        </div>
      </div>

      <form action={signOut} style={{ marginTop: 8 }}>
        <button type="submit" className="ghost" style={{ color: "var(--crimson)" }}>Sign out</button>
      </form>
    </main>
  );
}
