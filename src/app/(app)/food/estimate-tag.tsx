/** Marks a log entry as a guess from Eating out, with where it was. */
export function EstimateTag({ place }: { place?: string | null }) {
  return <span style={{ display: "block", fontSize: 15, fontWeight: 700, color: "var(--ember-text)", lineHeight: 1.4 }}>Estimate{place ? ` · ${place}` : ""}</span>;
}
