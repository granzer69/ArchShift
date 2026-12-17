import { useEffect, useMemo, useState } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  Handle,
  Position,
  MarkerType,
  useNodesState,
  ReactFlowProvider,
  useReactFlow,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  AppWindow,
  Boxes,
  Database,
  Cloud,
  Layers,
  Radio,
  Plus,
  Trash2,
  ArrowRight,
  Move,
  Network,
} from "lucide-react";
import {
  kinds,
  edgeTypes,
  fields,
  type Graph,
  type Component,
  type Edge,
} from "../../packages/shared/index";
import "./studio.css";
const icons = {
  FRONTEND: AppWindow,
  SERVICE: Boxes,
  DATABASE: Database,
  EXTERNAL: Cloud,
  CACHE: Layers,
  QUEUE: Radio,
};
const nice = (s: string) => s.replaceAll("_", " ").toLowerCase();
type CardNode = Node<{ item: Component }, "card">;
function Card({ data: { item } }: NodeProps<CardNode>) {
  const Icon = icons[item.kind];
  return (
    <div className={"arch-card " + item.kind}>
      <Handle type="target" position={Position.Left} />
      <Icon size={21} />
      <div>
        <small>{nice(item.kind)}</small>
        <strong title={item.label}>{item.label}</strong>
      </div>
      <Handle type="source" position={Position.Right} />
    </div>
  );
}
const nodeTypes = { card: Card };
type Props = {
  graph: Graph;
  onChange: (g: Graph) => void;
  locked?: boolean;
  readOnly?: boolean;
  highlight?: string[];
};
export function Studio(props: Props) {
  return (
    <ReactFlowProvider>
      <Canvas {...props} />
    </ReactFlowProvider>
  );
}
function Canvas({
  graph: g,
  onChange,
  locked = false,
  readOnly = false,
  highlight = [],
}: Props) {
  const [selected, pick] = useState("");
  const [source, setSource] = useState(""),
    [target, setTarget] = useState("");
  const [type, setType] = useState<Edge["type"]>("SYNC_API");
  const [notice, setNotice] = useState("");
  const flow = useReactFlow();
  const item = g.nodes.find((n) => n.id === selected),
    link = g.edges.find((e) => e.id === selected);
  const disabled = locked || readOnly;
  const nodeName = (id: string) =>
    g.nodes.find((n) => n.id === id)?.label ?? id;
  const cards = useMemo(
    () =>
      g.nodes.map((n) => ({
        id: n.id,
        data: { item: n },
        type: "card" as const,
        position: n.position,
        className: [
          selected === n.id ? "chosen" : "",
          highlight.includes(n.id) ? "lit" : "",
        ].join(" "),
      })),
    [g.nodes, selected, highlight.join(",")],
  );
  const [nodes, setNodes, handle] = useNodesState<CardNode>(cards);
  useEffect(() => setNodes(cards), [cards, setNodes]);
  const edges = g.edges.map((e) => {
    const active = e.id === selected || highlight.includes(e.id);
    const color = active ? "#02766b" : e.sensitive ? "#b6532e" : "#8999ac";
    return {
      id: e.id,
      source: e.source,
      target: e.target,
      type: e.source === e.target ? "step" : "smoothstep",
      label: nice(e.type) + (e.optional ? " ?" : ""),
      markerEnd: { type: MarkerType.ArrowClosed, color },
      style: {
        stroke: color,
        strokeWidth: active ? 3 : 1.6,
        strokeDasharray: e.optional ? "6 5" : undefined,
      },
      labelStyle: { fontSize: 10, fill: color, fontWeight: 600 },
      labelBgStyle: { fill: "#f7fafb" },
      animated: active,
    };
  });
  function changeNode(p: Partial<Component>) {
    onChange({
      ...g,
      nodes: g.nodes.map((n) => (n.id === selected ? { ...n, ...p } : n)),
    });
  }
  function changeEdge(p: Partial<Edge>) {
    onChange({
      ...g,
      edges: g.edges.map((e) => (e.id === selected ? { ...e, ...p } : e)),
    });
  }
  function add() {
    const id = crypto.randomUUID(),
      i = g.nodes.length;
    const position = { x: (i % 3) * 300, y: Math.floor(i / 3) * 160 };
    onChange({
      ...g,
      nodes: [
        ...g.nodes,
        {
          id,
          kind: "SERVICE",
          label: "Service " + (i + 1),
          metadata: {},
          position,
        },
      ],
    });
    pick(id);
    setNotice("");
    setTimeout(() => void flow.fitView({ duration: 250, maxZoom: 1.1 }), 80);
  }
  function connect(a: string, b: string) {
    if (!a || !b || disabled) return;
    if (
      g.edges.some((e) => e.source === a && e.target === b && e.type === type)
    ) {
      setNotice("That dependency already exists.");
      return;
    }
    const id = crypto.randomUUID();
    onChange({
      ...g,
      edges: [
        ...g.edges,
        { id, source: a, target: b, type, optional: false, sensitive: false },
      ],
    });
    pick(id);
    setNotice("");
  }
  const choices = g.nodes.map((n) => (
    <option key={n.id} value={n.id}>
      {n.label} · {n.id.slice(0, 4)}
    </option>
  ));
  const types = edgeTypes.map((t) => (
    <option key={t} value={t}>
      {t}
    </option>
  ));
  return (
    <section className="studio">
      <div className="map">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          fitView
          fitViewOptions={{ maxZoom: 1.15, padding: 0.22 }}
          minZoom={0.05}
          nodesDraggable={!readOnly}
          nodesConnectable={!disabled}
          deleteKeyCode={null}
          onNodesChange={handle}
          onNodeClick={(_, n) => pick(n.id)}
          onEdgeClick={(_, e) => pick(e.id)}
          onPaneClick={() => pick("")}
          onConnect={({ source, target }) => connect(source, target)}
          onNodeDragStop={(_, n) =>
            onChange({
              ...g,
              nodes: g.nodes.map((c) =>
                c.id === n.id ? { ...c, position: n.position } : c,
              ),
            })
          }
        >
          <Background gap={20} size={1.2} color="#c5cfd9" />
          <Controls showInteractive={false} />
        </ReactFlow>
        <div className="map-tools">
          <span>
            <Network size={15} /> {g.nodes.length} components · {g.edges.length}{" "}
            links
          </span>
          {!disabled && (
            <button type="button" onClick={add} disabled={g.nodes.length >= 64}>
              <Plus size={15} /> Add component
            </button>
          )}
        </div>
        {!g.nodes.length && (
          <div className="empty-map">
            <Boxes size={33} />
            <strong>
              {disabled ? "Empty architecture" : "Start with a component"}
            </strong>
            {!disabled && (
              <span>
                Add services and connect consumers to their dependencies.
              </span>
            )}
          </div>
        )}
      </div>
      <aside className="inspector">
        <h3>Inspector</h3>
        <label>
          Inspect
          <select value={selected} onChange={(e) => pick(e.target.value)}>
            <option value="">Choose an item</option>
            <optgroup label="Components">{choices}</optgroup>
            <optgroup label="Dependencies">
              {g.edges.map((e) => (
                <option key={e.id} value={e.id}>
                  {nodeName(e.source)} → {nodeName(e.target)} · {e.type}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        {item && (
          <>
            <label>
              Component name
              <input
                disabled={disabled}
                value={item.label}
                onChange={(e) => changeNode({ label: e.target.value })}
              />
            </label>
            <label>
              Kind
              <select
                disabled={disabled}
                value={item.kind}
                onChange={(e) =>
                  changeNode({ kind: e.target.value as Component["kind"] })
                }
              >
                {kinds.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            <details open>
              <summary>Revision tags</summary>
              <div className="tag-grid">
                {fields.map((k) => (
                  <label key={k}>
                    {k}
                    <input
                      disabled={disabled}
                      placeholder="Unset"
                      value={item.metadata[k] ?? ""}
                      onChange={(e) => {
                        const metadata = { ...item.metadata };
                        if (e.target.value) metadata[k] = e.target.value;
                        else delete metadata[k];
                        changeNode({ metadata });
                      }}
                    />
                  </label>
                ))}
              </div>
            </details>
            <details>
              <summary>
                <Move size={13} /> Position
              </summary>
              {(["x", "y"] as const).map((k) => (
                <label key={k}>
                  {k}
                  <input
                    type="number"
                    disabled={readOnly}
                    value={item.position[k]}
                    onChange={(e) =>
                      changeNode({
                        position: {
                          ...item.position,
                          [k]: Number(e.target.value),
                        },
                      })
                    }
                  />
                </label>
              ))}
            </details>
          </>
        )}
        {link && (
          <fieldset disabled={disabled}>
            <label>
              Consumer
              <select
                value={link.source}
                onChange={(e) => changeEdge({ source: e.target.value })}
              >
                {choices}
              </select>
            </label>
            <label>
              Dependency
              <select
                value={link.target}
                onChange={(e) => changeEdge({ target: e.target.value })}
              >
                {choices}
              </select>
            </label>
            <label>
              Relationship
              <select
                value={link.type}
                onChange={(e) =>
                  changeEdge({ type: e.target.value as Edge["type"] })
                }
              >
                {types}
              </select>
            </label>
            {(["optional", "sensitive"] as const).map((k) => (
              <label key={k}>
                <input
                  type="checkbox"
                  checked={link[k]}
                  onChange={(e) => changeEdge({ [k]: e.target.checked })}
                />{" "}
                {k}
              </label>
            ))}
          </fieldset>
        )}
        {(item || link) && (
          <>
            <small className="uuid">{selected}</small>
            {!disabled && (
              <button
                className="remove-item"
                onClick={() => {
                  if (
                    item &&
                    g.edges.some((e) =>
                      [e.source, e.target].includes(selected),
                    ) &&
                    !confirm(
                      "Remove this component and its connected dependencies?",
                    )
                  )
                    return;
                  onChange({
                    nodes: g.nodes.filter((n) => n.id !== selected),
                    edges: g.edges.filter(
                      (e) => ![e.source, e.target, e.id].includes(selected),
                    ),
                  });
                  pick("");
                  setSource("");
                  setTarget("");
                }}
              >
                <Trash2 size={14} /> Remove {item ? "component" : "dependency"}
              </button>
            )}
          </>
        )}
        {!disabled && g.nodes.length > 0 && (
          <fieldset className="wiring">
            <legend>Connect components</legend>
            <label>
              From
              <select
                aria-label="From"
                value={source}
                onChange={(e) => setSource(e.target.value)}
              >
                <option value="">Consumer</option>
                {choices}
              </select>
            </label>
            <label>
              To
              <select
                aria-label="To"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
              >
                <option value="">Dependency</option>
                {choices}
              </select>
            </label>
            <label>
              Link type
              <select
                value={type}
                onChange={(e) => setType(e.target.value as Edge["type"])}
              >
                {types}
              </select>
            </label>
            <button
              disabled={!source || !target || g.edges.length >= 128}
              onClick={() => connect(source, target)}
            >
              Connect <ArrowRight size={14} />
            </button>
          </fieldset>
        )}
        {notice && <p role="alert">{notice}</p>}
      </aside>
    </section>
  );
}
