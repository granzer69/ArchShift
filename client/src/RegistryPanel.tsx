import { useState } from "react";
import {
  contractKinds,
  edgeTypes,
  type Registry,
  type Graph,
  type Contract,
} from "../../packages/shared/index";
import { Pencil, Trash2, Plus, X } from "lucide-react";
import "./panels.css";
type Group = keyof Registry;
type Entry = Registry[Group][number];
type Props = {
  onEditingChange?: (editing: boolean) => void;
  registry: Registry;
  baseline: Graph;
  save: (
    path: string,
    method: "POST" | "PUT" | "DELETE",
    body?: unknown,
  ) => Promise<boolean>;
};
export function RegistryPanel({
  registry,
  baseline,
  save,
  onEditingChange,
}: Props) {
  const [draft, setDraft] = useState<{ group: Group; entry?: Entry }>();
  function edit(next: typeof draft) {
    setDraft(next);
    onEditingChange?.(!!next);
  }
  const name = (id: string) =>
    baseline.nodes.find((n) => n.id === id)?.label ??
    registry.journeys.find((j) => j.id === id)?.name ??
    "Missing " + id.slice(0, 8);
  return (
    <div className="rp">
      <p>
        Registry edits make open proposals stale. Register policies and coverage
        before branching.
      </p>
      {(["contracts", "journeys", "tests"] as const).map((group) => (
        <section key={group}>
          <header>
            <h3>
              {
                {
                  contracts: "Architecture contracts",
                  journeys: "User journeys",
                  tests: "Regression tests",
                }[group]
              }
            </h3>
            <button disabled={!!draft} onClick={() => edit({ group })}>
              <Plus size={14} /> Add {group.slice(0, -1)}
            </button>
          </header>
          {!registry[group].length && <p>No {group} registered.</p>}
          {registry[group].map((e) => (
            <article key={e.id}>
              <div>
                <strong>{e.name}</strong>
                <p>
                  {"steps" in e
                    ? e.steps.map(name).join(" → ")
                    : "componentIds" in e
                      ? [...e.componentIds, ...e.journeyIds]
                          .map(name)
                          .join(", ")
                      : [
                          e.severity,
                          e.kind,
                          "source" in e
                            ? name(e.source) + " → " + name(e.target)
                            : "",
                          "type" in e ? e.type : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                </p>
              </div>
              <button
                disabled={!!draft} aria-label={"Edit " + e.name}
                onClick={() => edit({ group, entry: e })}
              >
                <Pencil size={14} />
              </button>
              <button
                disabled={!!draft} aria-label={"Delete " + e.name}
                onClick={() => {
                  if (confirm("Delete " + e.name + "?"))
                    void save("/" + group + "/" + e.id, "DELETE");
                }}
              >
                <Trash2 size={14} />
              </button>
            </article>
          ))}
          {draft?.group === group && (
            <Editor
              key={group + draft.entry?.id}
              {...{
                registry,
                baseline,
                save,
                group,
                entry: draft.entry,
                close: () => edit(undefined),
              }}
            />
          )}
        </section>
      ))}
    </div>
  );
}
function Editor({
  group,
  entry,
  baseline,
  registry,
  save,
  close,
}: Props & { group: Group; entry?: Entry; close: () => void }) {
  const c = entry && "kind" in entry ? entry : undefined;
  const [kind, setKind] = useState<Contract["kind"]>(c?.kind ?? "NO_CYCLES");
  const [steps, setSteps] = useState(
    entry && "steps" in entry ? entry.steps : [],
  );
  const test = entry && "componentIds" in entry ? entry : undefined;
  const options = baseline.nodes.map((n) => (
    <option value={n.id} key={n.id}>
      {n.label} · {n.id.slice(0, 4)}
    </option>
  ));
  const [step, setStep] = useState(baseline.nodes[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  return (
    <form
      onSubmit={async (ev) => {
        ev.preventDefault();
        const data = new FormData(ev.currentTarget);
        const body =
          group === "tests"
            ? {
                name: data.get("name"),
                componentIds: data.getAll("componentIds"),
                journeyIds: data.getAll("journeyIds"),
              }
            : group === "journeys"
              ? { name: data.get("name"), steps }
              : Object.fromEntries([...data].filter(([, v]) => v !== ""));
        setBusy(true);
        try {
          if (
            await save(
              "/" + group + (entry ? "/" + entry.id : ""),
              entry ? "PUT" : "POST",
              body,
            )
          )
            close();
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        Name
        <input name="name" required defaultValue={entry?.name} />
      </label>
      {group === "contracts" && (
        <>
          <label>
            Rule
            <select
              name="kind"
              value={kind}
              onChange={(e) => setKind(e.target.value as Contract["kind"])}
            >
              {contractKinds.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label>
            Severity
            <select name="severity" defaultValue={c?.severity}>
              <option>BLOCK</option>
              <option>WARN</option>
            </select>
          </label>
          {(kind === "FORBIDDEN_DEPENDENCY" || kind === "REQUIRE_FALLBACK") &&
            (["source", "target"] as const).map((k) => (
              <label key={k}>
                {k}
                <select
                  required
                  name={k}
                  defaultValue={c && "source" in c ? c[k] : ""}
                >
                  <option value="">Choose component</option>
                  {options}
                </select>
              </label>
            ))}
          {kind === "FORBIDDEN_DEPENDENCY" && (
            <label>
              Type
              <select name="type" defaultValue={c && "type" in c ? c.type : ""}>
                <option value="">All types</option>
                {edgeTypes.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
          )}
        </>
      )}
      {group === "journeys" && (
        <>
          <label>
            Next component
            <select value={step} onChange={(e) => setStep(e.target.value)}>
              {options}
            </select>
          </label>
          <button
            type="button"
            disabled={!step || steps.length >= 32}
            onClick={() => setSteps([...steps, step])}
          >
            Append step
          </button>
          <ol>
            {steps.map((id, i) => (
              <li key={i}>
                {baseline.nodes.find((n) => n.id === id)?.label ?? "Missing"}{" "}
                <button
                  type="button"
                  aria-label={"Remove step " + (i + 1)}
                  onClick={() => setSteps(steps.filter((_, j) => i !== j))}
                >
                  <X size={12} />
                </button>
              </li>
            ))}
          </ol>
        </>
      )}
      {group === "tests" && (
        <>
          <fieldset>
            <legend>Covered components</legend>
            {baseline.nodes.map((n) => (
              <label key={n.id}>
                <input
                  type="checkbox"
                  name="componentIds"
                  value={n.id}
                  defaultChecked={test?.componentIds.includes(n.id)}
                />
                {n.label}
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend>Covered journeys</legend>
            {registry.journeys.map((j) => (
              <label key={j.id}>
                <input
                  type="checkbox"
                  name="journeyIds"
                  value={j.id}
                  defaultChecked={test?.journeyIds.includes(j.id)}
                />
                {j.name}
              </label>
            ))}
          </fieldset>
        </>
      )}
      <button disabled={busy || (group === "journeys" && !steps.length)}>
        Save {group.slice(0, -1)}
      </button>{" "}
      <button type="button" onClick={close}>
        Cancel
      </button>
    </form>
  );
}
