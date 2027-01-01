// @vitest-environment jsdom
// Building a dish: the math, what gets saved, and the screen itself.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { cleanRecipe, dishLabel, dishTotal } from "@/lib/dish";
import { applyFoodOp, type FoodKit, type SavedFood } from "@/lib/offline/food-state";
import { scale, type Label } from "@/lib/portion";
import type { FoodOp } from "@/lib/offline/types";

const h = vi.hoisted(() => ({ ops: [] as unknown[], n: 0 }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/offline/outbox", () => ({ enqueue: async (op: unknown) => { h.ops.push(op); }, uuid: () => `id-${++h.n}`, flushFood: async () => true }));
vi.mock("@/lib/offline/food", () => ({ refreshFood: async () => {}, useFoodKit: () => null }));
vi.mock("@/lib/offline/use-sync", () => ({ useSync: () => ({ items: [], online: true }) }));
vi.mock("@/app/(app)/food/held-photos", () => ({ HeldPhotos: () => null }));
vi.mock("@/app/(app)/food/held-meals", () => ({ HeldMeals: () => null }));
vi.mock("@/app/(app)/food/actions", () => ({ estimateFood: vi.fn(), estimateMeal: vi.fn() }));
vi.mock("@/lib/offline/food-meals", () => ({ holdMeal: vi.fn() }));
import { AddFood } from "@/app/(app)/food/add/add-food";

const g = (kcal: number, fat: number | null, carbs: number | null, protein: number, unit: "g" | "ml" = "g"): Label => ({ kcal, fat_g: fat, carbs_g: carbs, protein_g: protein, baseG: 100, packG: null, unit });
const whey = g(361, 0.5, 2, 87), powder = g(441, 13, 19, 49), milk = g(61, 3.3, 4.8, 3.2, "ml");
const eggs: Label = { kcal: 189, fat_g: 15, carbs_g: 1, protein_g: 13, baseG: null, packG: null };
const pancakes = [{ label: whey, amount: 44 }, { label: powder, amount: 30 }, { label: milk, amount: 100 }, { label: eggs, amount: 1 }, { label: g(76, 0, 19, 0), amount: 11 }];
const saved: SavedFood[] = [
  { id: "s-whey", name: "Whey", label: whey, lastAmount: 20 }, { id: "s-eggs", name: "Eggs (2 large)", label: eggs, lastAmount: 0.5 },
];

describe("dish math", () => {
  it("adds up foods by weight and by pack", () => {
    const t = dishTotal(pancakes);
    expect(t.kcal).toBeCloseTo(549.5, 1);
    expect(t.protein_g).toBeCloseTo(69.18, 2);
  });
  it("uses the cooked weight for per 100 g", () => {
    const l = dishLabel(dishTotal(pancakes), 245);
    expect(l).toMatchObject({ kcal: 224, protein_g: 28.2, fat_g: 9.2, carbs_g: 5.9, baseG: 100, packG: 245 });
    expect(scale(l, 105).kcal).toBe(235);
  });
  it("doesn't pretend to know fat when a food's fat is unknown", () => {
    expect(dishTotal([{ label: whey, amount: 50 }, { label: g(100, null, 5, 5), amount: 50 }]).fat_g).toBeNull();
  });
  it("adds up fiber when every food has it, and says unknown when one doesn't", () => {
    const a = { label: { ...whey, fiber_g: 2 }, amount: 50 }, b = { label: { ...powder, fiber_g: 10 }, amount: 30 };
    expect(dishTotal([a, b]).fiber_g).toBeCloseTo(4);
    expect(dishLabel(dishTotal([a, b]), 80).fiber_g).toBe(5);
    expect(dishTotal([a, { label: milk, amount: 10 }]).fiber_g).toBeNull();
  });
  it("drops unusable foods from a recipe", () => {
    expect(cleanRecipe([{ name: "Whey", label: whey, amount: 44, savedId: null }, { name: "", amount: 1 }, null])).toHaveLength(1);
    expect(cleanRecipe("nope")).toBeNull();
  });
});

describe("the phone's copy", () => {
  const kit: FoodKit = { from: "2027-01-01", saved: [], entries: [], targets: { kcal: null, protein: null, carbs: null, fat: null } };
  const entry = { id: "e1", day: "2027-01-02", name: "Pancakes", kcal: 1, protein_g: 1, carbs_g: 1, fat_g: 1, portion: null, source: "manual" as const, at: "2027-01-02T09:00:00Z" };
  const recipe = [{ name: "Whey", label: whey, amount: 44, savedId: null }];
  it("keeps a dish's ingredients when it's logged again from its label", () => {
    const op: FoodOp = { a: "food", entry, savedId: null, amount: null, save: { id: "d1", label: whey, amount: 1, recipe } };
    const again: FoodOp = { a: "food", entry: { ...entry, id: "e2" }, savedId: "d1", amount: 1, save: { id: "d1", label: powder, amount: 1 } };
    const k = applyFoodOp(applyFoodOp(kit, op), again);
    expect(k.saved).toHaveLength(1);
    expect(k.saved[0]).toMatchObject({ id: "d1", label: powder, recipe });
  });
  it("saves a new food without logging it", () => {
    const k = applyFoodOp(kit, { a: "savedPut", id: "n1", name: "Baking powder", label: whey, amount: 11, at: entry.at });
    expect(k.saved[0].name).toBe("Baking powder");
    expect(k.entries).toHaveLength(0);
  });
});

describe("Build a dish", () => {
  const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
  const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  beforeEach(() => { h.ops.length = 0; localStorage.clear(); sessionStorage.clear(); window.scrollTo = () => {}; window.confirm = () => true; });
  afterEach(cleanup);
  const build = async () => {
    render(<AddFood day="2027-01-02" back="/food" saved={saved} />);
    await settle();
    click("Build a dish");
    type("Dish name", "Test pancakes");
    type("Add a food", "whey"); click("Whey");
    type(/^Whey, amount/, "50");
    type("Add a food", "egg"); click("Eggs (2 large)");
  };

  it("logs a weighed plate and saves the dish with its ingredients", async () => {
    await build();
    click("Weigh it");
    type("Whole dish, cookedg", "200"); type("Your plateg", "100");
    click("Log 185 kcal");
    await settle();
    expect(h.ops).toHaveLength(1);
    expect(h.ops[0]).toMatchObject({ a: "food", entry: { name: "Test pancakes", kcal: 185, portion: "100 g" }, save: { amount: 100, label: { baseG: 100, packG: 200 }, recipe: [{ name: "Whey", amount: 50 }, { amount: 1 }] } });
    expect(localStorage.getItem("coltasi-dish-draft")).toBeNull();
  });
  it("won't log a plate heavier than the dish, or a food with no amount", async () => {
    await build();
    click("Weigh it");
    type("Whole dish, cookedg", "100"); type("Your plateg", "200");
    click(/^Log/); await settle();
    expect(screen.getByRole("alert").textContent).toMatch(/can't weigh more/);
    type(/^Whey, amount/, "");
    click(/^Log/); await settle();
    expect(screen.getByRole("alert").textContent).toMatch(/how much Whey/);
    expect(h.ops).toHaveLength(0);
  });
  it("keeps an unfinished dish for later", async () => {
    await build();
    click("Finish later");
    click("Finish dish");
    expect((screen.getByLabelText(/^Whey, amount/) as HTMLInputElement).value).toBe("50");
  });
  it("adds a new food typed in by hand, and saves it", async () => {
    await build();
    type("Add a food", "Honey"); click("Type it in");
    type("Energykcal", "304"); type("Grams eaten", "10");
    click("Add to dish"); await settle();
    expect(h.ops[0]).toMatchObject({ a: "savedPut", name: "Honey", label: { kcal: 304 }, amount: 10 });
    expect(screen.getByLabelText(/^Honey, amount/)).toBeTruthy();
  });
});
