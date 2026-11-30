// ==================================================
// Vista del domiciliario: filtros y agrupación (lógica pura)
// ==================================================
// La API entrega sus pedidos de hoy (despachados y entregados); buscar por cliente y
// filtrar por zona se hace aquí, como en el tablero.

import { DriverOrderRow } from '@core/Models/CoreModule/driver-order.model';
import { OrderState } from '@core/Models/Shared/api-types.model';
import { normalizeText } from './text.utils';

export type DeliveriesTab = 'pending' | 'delivered';

export interface DeliveriesFilters {
	search: string; // nombre del cliente (contiene, sin tildes ni mayúsculas)
	zone: string; // nombre de la zona; '' = todas
}

export const EMPTY_DELIVERIES_FILTERS: DeliveriesFilters = { search: '', zone: '' };

export function isPendingDelivery(row: DriverOrderRow): boolean {
	return row.state === OrderState.DISPATCHED;
}

export function filterDeliveries(rows: readonly DriverOrderRow[], filters: DeliveriesFilters): DriverOrderRow[] {
	const search = normalizeText(filters.search.trim());
	return rows.filter(
		(row) => (!search || normalizeText(row.client_name).includes(search)) && (!filters.zone || row.zone_name === filters.zone)
	);
}

// Pestaña: por entregar (despachados, en el orden en que salieron) o entregados (el
// último entregado arriba)
export function rowsForTab(rows: readonly DriverOrderRow[], tab: DeliveriesTab): DriverOrderRow[] {
	if (tab === 'pending') return rows.filter(isPendingDelivery);
	return rows
		.filter((row) => row.state === OrderState.DELIVERED)
		.sort((a, b) => (b.delivery_time ?? '').localeCompare(a.delivery_time ?? ''));
}

// Zonas presentes en sus pedidos, A-Z
export function deliveryZoneOptions(rows: readonly DriverOrderRow[]): { value: string; label: string }[] {
	const zones = [...new Set(rows.map((row) => row.zone_name))];
	return zones.sort((a, b) => a.localeCompare(b, 'es')).map((zone) => ({ value: zone, label: zone }));
}

// Quita un pedido entregado de "por entregar" sin esperar la recarga
export function replaceDelivery(rows: readonly DriverOrderRow[], updated: DriverOrderRow): DriverOrderRow[] {
	return rows.map((row) => (row.id_order === updated.id_order ? updated : row));
}

// Enlace tel: con el número tal cual (10 dígitos en Colombia)
export function phoneHref(phone: string | null): string | null {
	const digits = (phone ?? '').replace(/\D/g, '');
	return digits ? `tel:${digits}` : null;
}
