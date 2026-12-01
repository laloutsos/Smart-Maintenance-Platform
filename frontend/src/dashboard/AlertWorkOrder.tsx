import type { Alert, WorkOrder } from "../services/api";
import { formatStatus } from "./display";
import { WorkOrderForm } from "./WorkOrderForm";

export function AlertWorkOrder({ alert, order, onSaved }: {
  alert: Alert;
  order?: WorkOrder;
  onSaved: (order: WorkOrder, created: boolean) => void;
}) {
  return (
    <details className="linked-work-order">
      <summary>
        {order ? `WO-${order.id} | ${order.title} | ${formatStatus(order.status)}` : "Create work order"}
      </summary>
      {order
        ? <WorkOrderForm order={order} onSaved={onSaved} />
        : <WorkOrderForm alert={alert} onSaved={onSaved} />}
    </details>
  );
}
