// ==================================================
// Vista: Mis entregas (domiciliario, rol VENDEDOR)
// ==================================================
// La única vista del domiciliario, pensada para el celular. Muestra SUS pedidos de hoy
// que ya salieron de la empresa (GET /drivers/me/orders): «Por entregar» (despachados)
// y «Entregados». Busca por cliente y filtra por zona en el navegador.
//
// - Detalle del pedido en un modal (productos, dirección, teléfono, cómo paga).
// - «Marcar entregado» pide confirmación (no se puede deshacer) y la API registra la
//   hora. Desde el detalle, primero se cierra el modal: la alerta quedaría detrás.
// - Tiempo real: cuando el gestor le asigna, reasigna, despacha o edita un pedido, la
//   API le avisa (solo de los suyos) y la lista se recarga sola. Si la conexión se cae,
//   vuelve al refresco de cada minuto (mismo respaldo que el tablero).

import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { debounceTime, filter, firstValueFrom } from 'rxjs';

import { EmptyStateComponent } from '@components/Shared/empty-state/empty-state.component';
import { FilterSelectComponent } from '@components/Shared/filter-select/filter-select.component';
import { IconButtonComponent } from '@components/Shared/icon-button/icon-button.component';
import { IconComponent } from '@components/Shared/icon/icon.component';
import { ModalComponent } from '@components/Shared/modal/modal.component';
import { SearchInputComponent } from '@components/Shared/search-input/search-input.component';
import { StatusBadgeComponent } from '@components/Shared/status-badge/status-badge.component';
import { TabItem, TabsComponent } from '@components/Shared/tabs/tabs.component';
import { DriverOrderDetail, DriverOrderRow } from '@core/Models/CoreModule/driver-order.model';
import { PAYMENT_METHOD_LABELS, PaymentMethod } from '@core/Models/Shared/api-types.model';
import { ApiTimePipe } from '@core/Pipes/api-time.pipe';
import { BogotaDatePipe } from '@core/Pipes/bogota-date.pipe';
import { CopCurrencyPipe } from '@core/Pipes/cop-currency.pipe';
import { ApiAlertService } from '@core/Service/Alerts/api-alert.service';
import { DriverOrdersService } from '@core/Service/CoreModule/driver-orders.service';
import { RealtimeService } from '@core/Service/Realtime/realtime.service';
import { OFFLINE_REFRESH_MS, REALTIME_DEBOUNCE_MS, affectsBoardDay, autoRefreshDue } from '@core/Utils/board-realtime.utils';
import { todayBogota } from '@core/Utils/date.utils';
import {
	DeliveriesTab,
	EMPTY_DELIVERIES_FILTERS,
	deliveryZoneOptions,
	filterDeliveries,
	isPendingDelivery,
	phoneHref,
	replaceDelivery,
	rowsForTab,
} from '@core/Utils/driver-orders.utils';
import { escapeHtml } from '@core/Utils/html.utils';

type LoadMode = 'initial' | 'manual' | 'silent';

@Component({
	selector: 'app-my-deliveries',
	imports: [
		ApiTimePipe,
		BogotaDatePipe,
		CopCurrencyPipe,
		EmptyStateComponent,
		FilterSelectComponent,
		IconButtonComponent,
		IconComponent,
		ModalComponent,
		SearchInputComponent,
		StatusBadgeComponent,
		TabsComponent,
	],
	changeDetection: ChangeDetectionStrategy.OnPush,
	templateUrl: './my-deliveries.component.html',
	host: { '(document:visibilitychange)': 'onVisibilityChange()' },
})
export class MyDeliveriesComponent {
	private readonly deliveries = inject(DriverOrdersService);
	private readonly apiAlert = inject(ApiAlertService);
	private readonly realtime = inject(RealtimeService);

	// ----- Datos -----
	private readonly rows = signal<DriverOrderRow[]>([]);
	protected readonly loading = signal(true);
	protected readonly loadFailed = signal(false);
	protected readonly refreshing = signal(false);
	protected readonly stale = signal(false);
	protected readonly lastUpdated = signal<Date | null>(null);
	protected readonly live = computed(() => this.realtime.state() === 'open');
	private inFlight = false;
	private reloadQueued = false;

	// ----- Filtros y pestañas -----
	protected readonly search = signal(EMPTY_DELIVERIES_FILTERS.search);
	protected readonly zone = signal(EMPTY_DELIVERIES_FILTERS.zone);
	protected readonly tab = signal<DeliveriesTab>('pending');
	protected readonly zoneOptions = computed(() => deliveryZoneOptions(this.rows()));
	private readonly filtered = computed(() => filterDeliveries(this.rows(), { search: this.search(), zone: this.zone() }));
	protected readonly visible = computed(() => rowsForTab(this.filtered(), this.tab()));
	protected readonly hasFilters = computed(() => this.search().trim() !== '' || this.zone() !== '');
	protected readonly tabs = computed<TabItem[]>(() => [
		{ id: 'pending', label: 'Por entregar', count: rowsForTab(this.filtered(), 'pending').length },
		{ id: 'delivered', label: 'Entregados', count: rowsForTab(this.filtered(), 'delivered').length },
	]);

	// ----- Detalle -----
	protected readonly detailOpen = signal(false);
	protected readonly detail = signal<DriverOrderDetail | null>(null);
	protected readonly detailLoading = signal(false);
	protected readonly detailError = signal(false);
	protected readonly detailTitle = computed(() => {
		const order = this.detail();
		return order ? `Pedido ${order.purchase_order}` : 'Pedido';
	});

	protected readonly timeOptions: Intl.DateTimeFormatOptions = { hour: 'numeric', minute: '2-digit', hour12: true };
	protected readonly paymentLabels = PAYMENT_METHOD_LABELS;
	protected readonly CASH = PaymentMethod.CASH;
	protected readonly isPending = isPendingDelivery;
	protected readonly phoneHref = phoneHref;

	constructor() {
		void this.load('initial');

		// Tiempo real: la API solo le manda los eventos de sus pedidos
		this.realtime
			.listen()
			.pipe(
				filter((message) => affectsBoardDay(message, todayBogota())),
				debounceTime(REALTIME_DEBOUNCE_MS),
				takeUntilDestroyed()
			)
			.subscribe(() => void this.load('silent', true));

		// Respaldo: 1 min sin conexión en vivo, 5 min con ella
		const timer = setInterval(() => {
			if (!document.hidden && autoRefreshDue(this.lastUpdated(), Date.now(), this.live())) void this.load('silent');
		}, OFFLINE_REFRESH_MS);
		inject(DestroyRef).onDestroy(() => clearInterval(timer));
	}

	protected setTab(id: string): void {
		this.tab.set(id === 'delivered' ? 'delivered' : 'pending');
	}

	protected clearFilters(): void {
		this.search.set('');
		this.zone.set('');
	}

	protected refresh(): void {
		void this.load('manual');
	}

	protected onVisibilityChange(): void {
		const last = this.lastUpdated();
		if (!document.hidden && last && autoRefreshDue(last, Date.now(), this.live())) void this.load('silent');
	}

	// ----- Detalle -----
	protected async openDetail(row: DriverOrderRow): Promise<void> {
		this.detail.set({ ...row, items: [] });
		this.detailError.set(false);
		this.detailLoading.set(true);
		this.detailOpen.set(true);
		try {
			this.detail.set(await firstValueFrom(this.deliveries.getOne(row.id_order)));
		} catch {
			// Puede que ya no sea suyo (lo reasignaron): se avisa en el modal y se recarga
			this.detailError.set(true);
			void this.load('silent');
		} finally {
			this.detailLoading.set(false);
		}
	}

	// ----- Entregar -----
	protected async deliver(row: DriverOrderRow): Promise<void> {
		if (this.detailOpen()) {
			this.detailOpen.set(false);
			// Espera a que el <dialog> se cierre: la alerta de confirmación quedaría detrás
			await new Promise((resolve) => setTimeout(resolve));
		}
		const result = await this.apiAlert.confirmAndRun(
			{
				title: '¿Marcar como entregado?',
				html:
					`<strong>${escapeHtml(row.client_name)}</strong> · pedido ${escapeHtml(row.purchase_order)}<br>` +
					'Se registra la hora actual y no se puede deshacer.',
				icon: 'question',
				confirmText: 'Sí, entregado',
			},
			() => this.deliveries.deliver(row.id_order),
			{ successToast: 'Pedido entregado', errorTitle: 'No se pudo marcar como entregado' }
		);
		if (result.ok) {
			this.rows.update((rows) => replaceDelivery(rows, result.data));
		} else if (!('cancelled' in result)) {
			// Ya no estaba despachado o ya no es suyo: se trae la lista actual
			void this.load('silent', true);
		}
	}

	// ----- Carga -----
	// `queue`: si hay una carga en curso, se vuelve a cargar al terminar (un aviso en tiempo
	// real o un error al entregar no puede perderse)
	private async load(mode: LoadMode, queue = false): Promise<void> {
		if (this.inFlight) {
			if (queue || mode === 'manual') this.reloadQueued = true;
			return;
		}
		this.inFlight = true;
		if (mode === 'manual') this.refreshing.set(true);
		try {
			this.rows.set(await firstValueFrom(this.deliveries.getToday()));
			this.lastUpdated.set(new Date());
			this.loadFailed.set(false);
			this.stale.set(false);
		} catch (error) {
			if (mode === 'initial') this.loadFailed.set(true);
			else this.stale.set(true);
			if (mode === 'manual') await this.apiAlert.handleError(error, 'No se pudieron cargar tus pedidos');
		} finally {
			this.inFlight = false;
			this.loading.set(false);
			this.refreshing.set(false);
			if (this.reloadQueued) {
				this.reloadQueued = false;
				void this.load('silent');
			}
		}
	}
}
