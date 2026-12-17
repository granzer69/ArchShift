import { z } from "zod";

export const id = z.uuidv4().regex(/^[a-f0-9-]+$/);
export const label = (max = 80) =>
  z
    .string()
    .regex(/^[^\p{Cc}\p{Cs}]+$/u)
    .trim()
    .min(1)
    .refine((v) => Array.from(v).length <= max);
export const kinds = [
  "FRONTEND",
  "SERVICE",
  "DATABASE",
  "QUEUE",
  "CACHE",
  "EXTERNAL",
] as const;
export const edgeTypes = [
  "SYNC_API",
  "ASYNC_EVENT",
  "DATA_READ",
  "DATA_WRITE",
  "AUTH",
  "CACHE",
  "FALLBACK",
  "DEPLOYMENT",
] as const;
export const fields = [
  "api",
  "event",
  "schema",
  "capacity",
  "auth",
  "config",
] as const;
export const contractKinds = [
  "FORBIDDEN_DEPENDENCY",
  "NO_CYCLES",
  "NO_FRONTEND_DATABASE",
  "REQUIRE_FALLBACK",
  "NO_SENSITIVE_EXTERNAL",
] as const;
const coord = z.number().min(-10000).max(10000);
const tag = label(40).optional();
export const component = z.strictObject({
  id,
  kind: z.enum(kinds),
  label: label(),
  position: z.strictObject({ x: coord, y: coord }),
  metadata: z.strictObject({
    api: tag,
    event: tag,
    schema: tag,
    capacity: tag,
    auth: tag,
    config: tag,
  }),
});
export const edge = z.strictObject({
  id,
  source: id,
  target: id,
  type: z.enum(edgeTypes),
  optional: z.boolean().default(false),
  sensitive: z.boolean().default(false),
});
export const byId = (a: { id: string }, b: { id: string }) =>
  a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
const unique = (xs: string[]) => new Set(xs).size === xs.length;
export const graph = z
  .strictObject({
    nodes: z.array(component).max(64),
    edges: z.array(edge).max(128),
  })
  .superRefine(({ nodes, edges }, ctx) => {
    const ids = new Set(nodes.map((n) => n.id));
    if (
      ids.size !== nodes.length ||
      edges.some((e) => ids.has(e.id)) ||
      !unique(edges.map((e) => e.id))
    )
      ctx.addIssue({ code: "custom", message: "Duplicate ID" });
    if (!unique(edges.map((e) => [e.source, e.target, e.type].join(":"))))
      ctx.addIssue({ code: "custom", message: "Duplicate dependency" });
    if (edges.some((e) => !ids.has(e.source) || !ids.has(e.target)))
      ctx.addIssue({ code: "custom", message: "Missing endpoint" });
  })
  .transform(({ nodes, edges }) => ({
    nodes: nodes.sort(byId),
    edges: edges.sort(byId),
  }));
const header = { name: label(), severity: z.enum(["WARN", "BLOCK"]) };
export const contract = z
  .discriminatedUnion("kind", [
    z.strictObject({
      ...header,
      kind: z.literal("FORBIDDEN_DEPENDENCY"),
      source: id,
      target: id,
      type: z.enum(edgeTypes).optional(),
    }),
    z.strictObject({
      ...header,
      kind: z.literal("REQUIRE_FALLBACK"),
      source: id,
      target: id,
    }),
    z.strictObject({ ...header, kind: z.literal("NO_CYCLES") }),
    z.strictObject({ ...header, kind: z.literal("NO_FRONTEND_DATABASE") }),
    z.strictObject({ ...header, kind: z.literal("NO_SENSITIVE_EXTERNAL") }),
  ])
  .refine((c) => c.kind !== "REQUIRE_FALLBACK" || c.source !== c.target);
export const journey = z.strictObject({
  name: label(),
  steps: z.array(id).min(1).max(32),
});
const refs = (max: number) =>
  z
    .array(id)
    .max(max)
    .refine(unique)
    .transform((xs) => xs.sort());
export const regression = z
  .strictObject({ name: label(), componentIds: refs(32), journeyIds: refs(16) })
  .refine((t) => t.componentIds.length + t.journeyIds.length > 0);
export type Component = z.infer<typeof component>;
export type Edge = z.infer<typeof edge>;
export type Graph = z.infer<typeof graph>;
export type Contract = z.infer<typeof contract> & { id: string };
export type Journey = z.infer<typeof journey> & { id: string };
export type RegressionTest = z.infer<typeof regression> & { id: string };
export type Registry = {
  contracts: Contract[];
  journeys: Journey[];
  tests: RegressionTest[];
};
export type Binding = {
  baseVersion: number;
  rulesRevision: number;
  proposalRevision: number;
  engineVersion: number;
};
export type Change = {
  entity: "NODE" | "EDGE";
  id: string;
  kind:
    | "ADD_COMPONENT"
    | "REMOVE_COMPONENT"
    | "KIND_CHANGE"
    | "LABEL_CHANGE"
    | "API_CONTRACT_CHANGE"
    | "EVENT_SCHEMA_CHANGE"
    | "SCHEMA_CHANGE"
    | "CAPACITY_CHANGE"
    | "AUTH_CHANGE"
    | "CONFIG_CHANGE"
    | "DEPENDENCY_CHANGE";
  field: string;
  operation: "ADD" | "REMOVE" | "UPDATE";
  before: unknown;
  after: unknown;
};
export type Impact = {
  side: "BASE" | "CANDIDATE";
  componentId: string;
  changeIndex: number;
  distance: "DIRECT" | "INDIRECT";
  nodeIds: string[];
  edgeIds: string[];
  types: Edge["type"][];
  optional: boolean;
  ruleId: string;
  reason: string;
  action: string;
};
export type Finding = {
  registrationId: string;
  code: Contract["kind"] | "MISSING_REFERENCE";
  severity: "BLOCK" | "WARN";
  componentId: string;
  changeIndex: number | null;
  ruleId: string;
  nodeIds: string[];
  edgeIds: string[];
  reason: string;
  action: string;
};
export type Report = {
  binding: Binding;
  changes: Change[];
  impacts: Impact[];
  findings: Finding[];
  journeys: {
    journeyId: string;
    matches: {
      stepIndex: number;
      changeIndices: number[];
      impactIndices: number[];
      missing: boolean;
    }[];
  }[];
  regressions: {
    testId: string;
    componentIds: string[];
    journeyIds: string[];
  }[];
  blueprint: {
    ruleId: string;
    action: string;
    changeIndex: number | null;
    findingIndex: number | null;
    testId: string | null;
  }[];
};
export type Summary = {
  id: string;
  name: string;
  revision: number;
  currentVersion: number;
  rulesRevision: number;
  createdAt: string;
  updatedAt: string;
};
export type VersionInfo = {
  version: number;
  proposalId: string | null;
  createdAt: string;
};
export type Version = VersionInfo & { snapshot: Graph };
export type Proposal = {
  id: string;
  title: string;
  baseVersion: number;
  rulesRevision: number;
  candidate: Graph;
  revision: number;
  status:
    | "DRAFT"
    | "ANALYSED"
    | "IN_REVIEW"
    | "CHANGES_REQUESTED"
    | "APPROVED"
    | "MERGED";
  analysis: Binding | null;
  approval: Binding | null;
  feedback: string | null;
  createdAt: string;
  updatedAt: string;
};
export type ProposalView = Proposal & { stale: boolean };
export type Project = Omit<Summary, "id"> &
  Registry & {
    _id: string;
    ownerId: string;
    baseline: Graph;
    proposals: Proposal[];
    versions: Version[];
  };
