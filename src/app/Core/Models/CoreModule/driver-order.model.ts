// ==================================================
// Modelos: vista del domiciliario (/drivers/me/orders)
// ==================================================
// Espejo de app/schemas/coreModule/driver_order_schema.py. Sus pedidos de hoy ya
// despachados (por entregar) o entregados, con lo necesario para entregar.

import { InvoiceType, Money, OrderState, PaymentMethod, TimeString } from '@core/Models/Shared/api-types.model';

export interface DriverOrderRow {
	id_order: number;
	purchase_order: string;
	state: OrderState; // DISPATCHED (por entregar) o DELIVERED
	estimated_delivery: TimeString | null;
	dispatch_time: TimeString | null;
	delivery_time: TimeString | null; // hora en que lo entregó

	client_name: string;
	client_address: string | null;
	client_phone: string | null;
	neighborhood_name: string;
	zone_name: string;

	products: string; // "2 × BOLSA HIELO 2KG, 1 × BOTELLON"
	total_quantity: number;
	order_total: Money | null;
	payment_method: PaymentMethod; // efectivo: cobra al entregar
	invoice_type: InvoiceType;
	observations: string | null;
}

export interface DriverOrderItem {
	product_code: string;
	product_name: string;
	cant: number;
	unit_price: Money;
	subtotal: Money;
}

export interface DriverOrderDetail extends DriverOrderRow {
	items: DriverOrderItem[];
}
