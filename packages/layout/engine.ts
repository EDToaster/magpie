import type { Candidate, Placement, Variant } from "../sdk/contract";

type Size = { width: number; height: number };
const sizes: Variant[] = ["glance", "compact", "standard", "expanded"];
const limits = { anchor: 1, support: 1, feature: 2 };

// Never enter focus implicitly. Prefer shrinking over growing a module.
function variantFor(candidate: Candidate, target: number) {
  const available = sizes.filter((v) => candidate.variants.includes(v));
  return available.filter((v) => sizes.indexOf(v) <= target).at(-1) ?? available[0];
}

function select(candidates: Candidate[], manual: boolean) {
  const ranked = candidates
    .filter((c) => (c.pinned || c.score > 0) && variantFor(c, 2))
    .sort(
      (a, b) =>
        Number(b.pinned) - Number(a.pinned) || b.priority + b.score - (a.priority + a.score),
    );
  // An explicit view can intentionally repeat roles, e.g. two world clocks.
  if (manual) return ranked.slice(0, 4);
  const selected: Candidate[] = [];
  const counts = { anchor: 0, support: 0, feature: 0 };
  for (const c of ranked) {
    if (selected.length === 4) break;
    if (!c.pinned && counts[c.role] >= limits[c.role]) continue;
    selected.push(c);
    counts[c.role]++;
  }
  // Views made entirely of one role can still use a third reading slot.
  for (const c of ranked) {
    if (selected.length >= 3) break;
    if (!selected.includes(c)) selected.push(c);
  }
  return selected;
}

export function layout(
  candidates: Candidate[],
  { width, height }: Size,
  focus: string | null,
  manual = false,
): Placement[] {
  if (width <= 0 || height <= 0) return [];
  const focused = candidates.find((c) => c.id === focus);
  if (focused) {
    const variant = focused.variants.includes("focus") ? "focus" : variantFor(focused, 3);
    if (variant) return [{ id: focused.id, variant, column: 1, row: 1 }];
  }

  const selected = select(candidates, manual);
  const primary = selected
    .filter((c) => c.role !== "feature")
    .sort((a, b) => Number(a.role === "support") - Number(b.role === "support"));
  const features = selected.filter((c) => c.role === "feature");
  const ordered = primary.concat(features);
  // Keep anchor and support together, but split a longer group into balanced columns.
  const pair = features.length === 0 && primary.length === 2 && primary[0].role !== primary[1].role;
  const split =
    width < height || pair
      ? ordered.length
      : ordered.length === 4 || (primary.length === 2 && features.length)
        ? 2
        : 1;
  const columns = [ordered.slice(0, split), ordered.slice(split)];
  return selected.map((c) => {
    const column = columns[0].includes(c) ? 1 : 2;
    const stack = columns[column - 1];
    const crowded =
      stack.length > 3 || (c.role === "feature" && features.length > 1 && stack.length > 1);
    const narrow = width / (columns[1].length ? 2 : 1) < 350;
    const target =
      height < 300 || width < 300
        ? 0
        : crowded || narrow || height < 500
          ? 1
          : selected.length === 1
            ? 3
            : 2;
    return { id: c.id, variant: variantFor(c, target), column, row: stack.indexOf(c) + 1 };
  });
}
