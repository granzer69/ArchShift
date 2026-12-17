import type { Graph, Component, Edge } from "../../packages/shared/index";
export function sample(): Graph {
  const nodes: Component[] = [];
  function add(
    label: string,
    kind: Component["kind"],
    x: number,
    y: number,
    metadata: Component["metadata"] = {},
  ) {
    const id = crypto.randomUUID();
    nodes.push({ id, label, kind, position: { x, y }, metadata });
    return id;
  }
  const web = add("Storefront", "FRONTEND", 0, 135);
  const orders = add("Order service", "SERVICE", 322, 135, {
    api: "v1",
    event: "created-v1",
  });
  const db = add("Order records", "DATABASE", 660, 15, { schema: "v1" });
  const pay = add("Payments", "EXTERNAL", 660, 250, { api: "v2" });
  const mail = add("Notifications", "SERVICE", 0, 365);
  const link = (
    source: string,
    target: string,
    type: Edge["type"],
    optional = false,
  ): Edge => ({
    id: crypto.randomUUID(),
    source,
    target,
    type,
    sensitive: false,
    optional,
  });
  return {
    nodes,
    edges: [
      link(web, orders, "SYNC_API"),
      link(orders, db, "DATA_WRITE"),
      link(orders, pay, "SYNC_API"),
      link(mail, orders, "ASYNC_EVENT", true),
    ],
  };
}
