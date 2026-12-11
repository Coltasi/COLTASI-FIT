import { BackHeader } from "@/components/ui";
import { getContext } from "@/lib/data";
import { LIBRARY_GROUPS } from "@/lib/exercise-guides";
import { isAbMove, isRetired, mergedInto } from "@/lib/library";
import { LibraryList } from "./library-list";

export default async function LibraryPage() {
  const { supabase } = await getContext();
  const { data } = await supabase.from("exercises").select("id, name").is("created_by", null);
  const all = ((data ?? []) as { id: string; name: string }[]).filter((e) => !isRetired(e.name));
  const have = new Set(all.map((e) => e.name));
  const shown = all.filter((e) => !have.has(mergedInto(e.name) ?? ""));
  const idByName = new Map(shown.filter((e) => !isAbMove(e.name)).map((e) => [e.name, e.id]));
  const groups = LIBRARY_GROUPS
    .map(([g, names]) => ({ name: g, items: names.filter((n) => idByName.has(n)).map((n) => ({ id: idByName.get(n)!, name: n })) }))
    .filter((g) => g.items.length);
  // Library exercises not placed in a section above still show, so nothing in the library is hidden.
  const placed = new Set(LIBRARY_GROUPS.flatMap(([, names]) => names));
  const more = [...idByName].filter(([n]) => !placed.has(n)).sort(([a], [b]) => a.localeCompare(b)).map(([name, id]) => ({ id, name }));
  if (more.length) groups.push({ name: "More", items: more });

  const abs = shown.filter((e) => isAbMove(e.name)).sort((a, b) => a.name.localeCompare(b.name));
  if (abs.length) groups.push({ name: "Ab finisher only", items: abs });

  return (
    <main className="screen">
      <BackHeader href="/train" label="Train" title="Exercise library" />
      <LibraryList groups={groups} />
    </main>
  );
}
