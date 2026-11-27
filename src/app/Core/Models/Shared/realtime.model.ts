// ==================================================
// Tiempo real: eventos del stream GET /events/stream
// ==================================================
// Espejo de app/utils/enums/realtime_event_type.py y order_change_action.py del backend.
// Los eventos no traen datos del negocio: dicen QUÉ cambió (ids, días) y cada vista vuelve
// a pedir sus datos a los endpoints de siempre.

import { IsoDate } from './api-types.model';

export enum RealtimeEventType {
	ORDERS_CHANGED = 'orders.changed',
	// Del front: hay que recargar porque se pudo perder algo. Sale al conectar o reconectar
	// (evento `ready` del servidor) y cuando el servidor manda `resync`.
	RESYNC = 'resync',
}

export enum OrderChangeAction {
	CREATED = 'created',
	UPDATED = 'updated',
	ITEMS_UPDATED = 'items_updated',
	DISPATCHED = 'dispatched',
	DELIVERED = 'delivered',
	CANCELLED = 'cancelled',
}

export interface OrdersChangedData {
	action: OrderChangeAction;
	ids?: number[]; // puede faltar si eran demasiados
	dates: IsoDate[]; // días de entrega afectados
}

export type RealtimeMessage =
	| { type: RealtimeEventType.RESYNC }
	| { type: RealtimeEventType.ORDERS_CHANGED; data: OrdersChangedData };

// idle: nadie escucha · connecting: primera conexión · open: recibiendo · reconnecting: se cayó
export type RealtimeState = 'idle' | 'connecting' | 'open' | 'reconnecting';
