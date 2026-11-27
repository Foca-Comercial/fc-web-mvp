// ===== SERVICIO DE TIEMPO REAL (SSE) =====
// Una sola conexión por pestaña a GET /events/stream, compartida por todas las vistas que
// escuchan. Se abre con la primera suscripción y se cierra con la última (al salir de la
// vista), así las vistas que no usan tiempo real no mantienen nada abierto.
//
//   this.realtime.listen().pipe(takeUntilDestroyed()).subscribe((message) => { … });
//   this.realtime.state()  // 'open' = recibiendo en vivo
//
// Qué recibe cada usuario lo decide la API según su rol: aquí no se elige qué escuchar.
// Los eventos solo dicen qué cambió; la vista vuelve a pedir sus datos a sus endpoints.
//
// Detalles:
// - Se lee con fetch y no con EventSource, porque EventSource no permite enviar el header
//   Authorization (y un token en la URL quedaría en los logs). Como no pasa por HttpClient,
//   el interceptor no actúa: un 401 se resuelve aquí con el mismo AuthService.refresh()
//   (un solo refresh en vuelo para toda la app). Si no se puede renovar, expira la sesión.
// - `ready` (al conectar o reconectar) y `resync` del servidor se entregan como
//   RealtimeEventType.RESYNC: la vista recarga porque mientras estuvo desconectada se pudo
//   perder algo.
// - `reconnect`: el servidor cierra porque venció el access token; se reconecta de inmediato
//   con el token vigente (el AuthService lo renueva un minuto antes de vencer).
// - Si la conexión se cae (red, deploy de la API) se reintenta con espera creciente.

import { inject, Injectable, NgZone, signal } from '@angular/core';
import { firstValueFrom, Observable, share, Subscriber } from 'rxjs';

import { API_ENDPOINTS } from '@core/Constants/api-endpoints';
import { OrdersChangedData, RealtimeEventType, RealtimeMessage, RealtimeState } from '@core/Models/Shared/realtime.model';
import { AuthService } from '@core/Service/Auth/auth.service';
import { SseMessage, SseParser } from '@core/Utils/sse-parser.utils';

// Espera antes de cada reintento (ms); a partir del último se repite
const RETRY_DELAYS_MS = [1_000, 2_000, 5_000, 10_000, 30_000];

// `ready` (conectó) y `resync` (se pudo perder algo) son lo mismo para las vistas: recargar.
// Un evento que este front aún no conoce (API más nueva) se ignora.
function toRealtimeMessage(message: SseMessage): RealtimeMessage | null {
	if (message.event === 'ready' || message.event === RealtimeEventType.RESYNC) {
		return { type: RealtimeEventType.RESYNC };
	}
	if (message.event === RealtimeEventType.ORDERS_CHANGED) {
		const data = parseJson<OrdersChangedData>(message.data);
		return data ? { type: RealtimeEventType.ORDERS_CHANGED, data } : null;
	}
	return null;
}

function parseJson<T>(text: string): T | null {
	try {
		return JSON.parse(text) as T;
	} catch {
		return null; // datos ilegibles: se ignora el evento
	}
}

interface Control {
	stopped: boolean;
	abort: AbortController | null;
	wake: (() => void) | null; // corta la espera entre reintentos al cerrar
}

@Injectable({ providedIn: 'root' })
export class RealtimeService {
	private readonly auth = inject(AuthService);
	private readonly zone = inject(NgZone);

	private readonly current = signal<RealtimeState>('idle');
	readonly state = this.current.asReadonly();

	// Conexión compartida: la abre la primera suscripción y la cierra la última
	private readonly messages$ = new Observable<RealtimeMessage>((subscriber) => {
		const control: Control = { stopped: false, abort: null, wake: null };
		void this.run(subscriber, control);
		return () => {
			control.stopped = true;
			control.abort?.abort();
			control.wake?.();
			this.current.set('idle');
		};
	}).pipe(share());

	listen(): Observable<RealtimeMessage> {
		return this.messages$;
	}

	// ----- Conexión -----
	private async run(subscriber: Subscriber<RealtimeMessage>, control: Control): Promise<void> {
		let attempt = 0;
		let refreshedFor401 = false;

		while (!control.stopped) {
			const token = this.auth.getAccessToken();
			if (!token) {
				// Sin sesión no hay a qué conectarse (p. ej. justo al cerrar sesión)
				this.current.set('idle');
				return;
			}

			this.current.set(attempt === 0 ? 'connecting' : 'reconnecting');
			const abort = new AbortController();
			control.abort = abort;
			let planned = false; // el servidor pidió reconectar (token vencido): sin espera

			try {
				const response = await fetch(API_ENDPOINTS.realtimeStream, {
					headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream' },
					cache: 'no-store',
					signal: abort.signal,
				});

				if (response.status === 401) {
					// Un solo intento de renovar por cada 401 seguido: si la API vuelve a
					// rechazar con un token nuevo (usuario desactivado), la sesión terminó
					if (refreshedFor401 || !(await this.renewToken())) {
						this.current.set('idle');
						this.auth.expireSession();
						return;
					}
					refreshedFor401 = true;
					continue;
				}
				if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
				refreshedFor401 = false;

				const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
				const parser = new SseParser();
				for (;;) {
					const { value, done } = await reader.read();
					if (done) break;
					for (const message of parser.feed(value)) {
						if (message.event === 'ready') {
							attempt = 0;
							this.current.set('open');
						}
						if (message.event === 'reconnect') planned = true;
						this.emit(subscriber, message);
					}
				}
			} catch {
				// Red caída, la API se reinició o se abortó al cerrar: se reintenta abajo
			}

			if (control.stopped) return;
			if (!planned) {
				this.current.set('reconnecting');
				await this.wait(RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)], control);
				attempt++;
			}
		}
	}

	// Traduce un mensaje del stream a lo que reciben las vistas. Los eventos llegan desde
	// fetch: se entregan dentro de la zona de Angular
	private emit(subscriber: Subscriber<RealtimeMessage>, message: SseMessage): void {
		const next = toRealtimeMessage(message);
		if (next !== null) this.zone.run(() => subscriber.next(next));
	}

	private async renewToken(): Promise<boolean> {
		try {
			await firstValueFrom(this.auth.refresh());
			return true;
		} catch {
			return false;
		}
	}

	private wait(ms: number, control: Control): Promise<void> {
		return new Promise((resolve) => {
			const timer = setTimeout(done, ms + Math.random() * 500); // dispersa las reconexiones
			function done(): void {
				clearTimeout(timer);
				control.wake = null;
				resolve();
			}
			control.wake = done;
		});
	}
}
