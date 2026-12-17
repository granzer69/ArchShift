import { it, expect } from "vitest";
import { graph, contract, regression } from "./index.ts";
const id = crypto.randomUUID();
const node = {
  id,
  kind: "SERVICE",
  metadata: {},
  label: " Orders ",
  position: { x: 0, y: 0 },
};
const edge = {
  id: crypto.randomUUID(),
  source: id,
  target: id,
  type: "SYNC_API",
};
it("normalizes, allows cycles and parallel distinct types", () => {
  const g = graph.parse({
    nodes: [node],
    edges: [edge, { ...edge, id: crypto.randomUUID(), type: "AUTH" }],
  });
  expect(g.nodes[0].label).toBe("Orders");
  expect(g.edges.every((e) => !e.optional && !e.sensitive)).toBe(true);
});
it("rejects collisions, bad endpoints, excessive sizes, operators and unrecognized fields", () => {
  for (const nodes of [
    [node, node],
    [{ ...node, metadata: { $ne: 0 } }],
    [{ ...node, label: "x".repeat(81) }],
    Array.from({ length: 65 }, () => ({ ...node, id: crypto.randomUUID() })),
  ])
    expect(graph.safeParse({ nodes, edges: [] }).success).toBe(false);
  for (const edges of [
    [{ ...edge, id }],
    [edge, { ...edge, id: crypto.randomUUID() }],
    [{ ...edge, target: crypto.randomUUID() }],
    [{ ...edge, optional: "false" }],
  ])
    expect(graph.safeParse({ nodes: [node], edges }).success).toBe(false);
  expect(
    contract.safeParse({
      name: "a",
      severity: "BLOCK",
      kind: "REQUIRE_FALLBACK",
      source: id,
      target: id,
    }).success,
  ).toBe(false);
  expect(
    regression.safeParse({ name: "test", componentIds: [], journeyIds: [] })
      .success,
  ).toBe(false);
});
it("rejects controls before whitespace normalization and counts Unicode code points", () => {
  const parse = (label: string) =>
    graph.safeParse({ nodes: [{ ...node, label }], edges: [] }).success;
  for (const value of ["\tCart", "Order\n", "A\u0085B", "   ", "🌿".repeat(81)])
    expect(parse(value)).toBe(false);
  expect(parse("🌿".repeat(80))).toBe(true);
});

it("rejects lone UTF-16 surrogate code units", () => {
  const ok = (label:string) => graph.safeParse({ nodes: [{...node,label}], edges: [] }).success;
  expect(ok("\ud800")).toBe(false);
  expect(ok("\ude00")).toBe(false);
  expect(ok("\ud83d\ude00")).toBe(true);
});
it("checks ASCII boundaries and accepts astral characters by code point", () => {
  const result = (label: string) => graph.safeParse({ nodes: [{ ...node, label }], edges: [] });
  expect(result("a\u0001").success).toBe(false);
  expect(result("a".repeat(81)).success).toBe(false);
  expect(result("Hello").success).toBe(true);
  expect(result("a".repeat(80)).success).toBe(true);
  expect(result("\u{1F600}".repeat(41)).success).toBe(true);
});
