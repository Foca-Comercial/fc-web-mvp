import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { API_ENDPOINTS } from '@core/Constants/api-endpoints';
import { DriverOrderDetail, DriverOrderRow } from '@core/Models/CoreModule/driver-order.model';

// Vista del domiciliario (rol VENDEDOR): solo SUS pedidos de hoy. La API decide cuáles
// por el usuario del token; un pedido ajeno responde 404.
@Injectable({ providedIn: 'root' })
export class DriverOrdersService {
	private readonly http = inject(HttpClient);
	private readonly baseUrl = API_ENDPOINTS.driverOrders;

	// Despachados (por entregar) y entregados de hoy
	getToday(): Observable<DriverOrderRow[]> {
		return this.http.get<DriverOrderRow[]>(this.baseUrl);
	}

	getOne(idOrder: number): Observable<DriverOrderDetail> {
		return this.http.get<DriverOrderDetail>(`${this.baseUrl}/${idOrder}`);
	}

	// Marca el pedido como entregado con la hora actual (la pone la API)
	deliver(idOrder: number): Observable<DriverOrderDetail> {
		return this.http.post<DriverOrderDetail>(`${this.baseUrl}/${idOrder}/deliver`, {});
	}
}
