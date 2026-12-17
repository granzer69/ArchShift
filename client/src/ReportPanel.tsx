import type { Graph, Registry, Report } from "../../packages/shared/index";
import "./panels.css";
export function ReportPanel({
  report: r,
  registry,
  base,
  candidate,
  onHighlight,
}: {
  report: Report;
  base: Graph;
  candidate: Graph;
  registry: Registry;
  onHighlight: (ids: string[], side: "BASE" | "CANDIDATE") => void;
}) {
  const labels = new Map(
    [
      ...base.nodes,
      ...candidate.nodes,
      ...registry.journeys,
      ...registry.contracts,
      ...registry.tests,
    ].map((n) => [n.id, "label" in n ? n.label : n.name]),
  );
  const name = (id: string) => labels.get(id) ?? id;
  const explain = (s: string, side: "BASE" | "CANDIDATE" = "CANDIDATE") =>
    s.replace(/[a-f0-9-]{36}/g, (id) => {
      const node = (side === "BASE" ? base : candidate).nodes.find(n => n.id === id);
      return node ? `${node.label} [${id}]` : labels.has(id) ? `${labels.get(id)} [${id}]` : id;
    });
  const origin = (i: number | null) =>
    i === null
      ? "Existing or unresolved condition"
      : "Change " + (i + 1) + " · " + r.changes[i].kind;
  const value = (v: unknown) =>
    v === null
      ? "Absent"
      : typeof v === "object"
        ? JSON.stringify(v, null, 2)
        : String(v);
  const blockers = r.findings.filter((f) => f.severity === "BLOCK").length;
  return (
    <div className="rp analysis" aria-label="Proposal analysis">
      <header>
        <h2>Change review</h2>
        <strong className={blockers ? "block" : ""}>{blockers} blocking</strong>
      </header>
      <p>
        Potential effects from the declared model. A path reads from dependency
        to consumer. One witness per component and snapshot is shown, preferring
        required links.
      </p>
      <section>
        <h3>Semantic changes · {r.changes.length}</h3>
        {!r.changes.length && (
          <p>Change something besides layout to submit for review.</p>
        )}
        {r.changes.map((c, i) => (
          <details key={i} id={"change-" + i}>
            <summary>
              {i + 1}. {name(c.id)} · {c.kind} {c.field === "*" ? "" : c.field}
            </summary>
            <div className="comparison">
              <div>
                Baseline<pre>{value(c.before)}</pre>
              </div>
              <div>
                Proposal<pre>{value(c.after)}</pre>
              </div>
            </div>
          </details>
        ))}
      </section>
      <section>
        <h3>Policy findings · {r.findings.length}</h3>
        {!r.findings.length && (
          <p>
            {registry.contracts.length
              ? "No violations detected."
              : "No contracts registered."}
          </p>
        )}
        {r.findings.map((f, i) => (
          <article key={i} id={"finding-" + i}>
            <div>
              <strong className={f.severity === "BLOCK" ? "block" : ""}>
                {f.severity} · {name(f.registrationId)}
              </strong>
              <p>
                {explain(f.reason)} {f.action}
              </p>
              <small>
                {f.ruleId} · {origin(f.changeIndex)}
              </small>
            </div>
            {f.edgeIds.length > 0 && (
              <button
                onClick={() =>
                  onHighlight([...f.nodeIds, ...f.edgeIds], "CANDIDATE")
                }
              >
                Show evidence
              </button>
            )}
          </article>
        ))}
      </section>
      <section>
        <h3>Potential impacts · {r.impacts.length}</h3>
        {r.impacts.map((f, i) => (
          <article key={i} id={"impact-" + i}>
            <div>
              <strong>
                {(f.side === "BASE" ? base : candidate).nodes.find(n=>n.id===f.componentId)?.label ?? f.componentId} · {f.distance} ·{" "}
                {f.optional ? "Conditional" : "Required"} · {f.side}
              </strong>
              <p>{explain(f.reason, f.side)}</p>
              <p>Check — {f.action}</p>
              <small>
                {f.ruleId} · {origin(f.changeIndex)}
              </small>
            </div>
            <button
              onClick={() => onHighlight([...f.nodeIds, ...f.edgeIds], f.side)}
            >
              Trace path
            </button>
          </article>
        ))}
      </section>
      <section>
        <h3>Affected journeys · {r.journeys.length}</h3>
        {r.journeys.map((j) => (
          <div key={j.journeyId} id={"journey-"+j.journeyId}>
            <strong>{name(j.journeyId)}</strong>
            {j.matches.map((m) => (
              <p key={m.stepIndex}>
                Step {m.stepIndex + 1} ·{" "}
                {name(
                  registry.journeys.find((v) => v.id === j.journeyId)?.steps[
                    m.stepIndex
                  ] ?? "",
                )}{" "}
                {m.missing ? "(missing)" : ""}{" "}
                {m.changeIndices.map((i) => (
                  <a key={i} href={"#change-" + i}>
                    Change {i + 1}{" "}
                  </a>
                ))}
                {m.impactIndices.map((i) => (
                  <a key={i} href={"#impact-" + i}>
                    {r.impacts[i].side} path{" "}
                  </a>
                ))}
              </p>
            ))}
          </div>
        ))}
      </section>
      <section>
        <h3>Recommended regression tests · {r.regressions.length}</h3>
        <p>Recommendations only. No tests were executed by this analysis.</p>
        {r.regressions.map((t) => (
          <p key={t.testId} id={"test-"+t.testId}>
            <strong>{name(t.testId)}</strong> —{" "}
            {t.componentIds.map(id=><span key={id}>{name(id)}{" "}
              {r.changes.map((c,i)=>c.entity==="NODE"&&c.id===id&&c.kind!=="LABEL_CHANGE"?<a key={i} href={"#change-"+i}>Change {i+1} </a>:null)}
              {r.impacts.map((f,i)=>f.componentId===id?<a key={i} href={"#impact-"+i}>{f.side} path </a>:null)}
            </span>)}
            {t.journeyIds.map(id=><a key={id} href={"#journey-"+id}>{name(id)} </a>)}
          </p>
        ))}
      </section>
      <section>
        <details>
          <summary>Implementation blueprint · {r.blueprint.length}</summary>
          <ol>
            {r.blueprint.map((b, i) => (
              <li key={i}>
                {explain(b.action)}{" "}
                <small>
                  {b.ruleId}{" "}
                  {b.changeIndex !== null ? (
                    <a href={"#change-" + b.changeIndex}>
                      Change {b.changeIndex + 1}
                    </a>
                  ) : b.findingIndex !== null ? (
                    <a href={"#finding-" + b.findingIndex}>
                      Finding {b.findingIndex + 1}
                    </a>
                  ) : b.testId ? <a href={"#test-"+b.testId}>Test evidence</a> : null}
                </small>
              </li>
            ))}
          </ol>
        </details>
      </section>
    </div>
  );
}
