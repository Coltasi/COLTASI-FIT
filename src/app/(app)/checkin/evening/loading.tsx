/** The check-in's own colour while it loads, so it doesn't flash the grey placeholder. */
export default function Loading() {
  return <main className="ck pm" aria-busy="true" aria-label="Loading"><div className="ck-top" /></main>;
}
