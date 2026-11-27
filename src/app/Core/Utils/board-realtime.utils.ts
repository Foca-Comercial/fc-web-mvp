// ==================================================
// Tablero de despachos: cuándo recargar (tiempo real + respaldo)
// ==================================================
// El tablero recarga cuando la API avisa que cambiaron pedidos del día que se está viendo
// (RealtimeService). El polling queda como respaldo: cada 5 minutos con la conexión en vivo
// (por si se perdió algo sin enterarse) y cada minuto, como antes, si no hay conexión.
// Funciones puras (reciben `now`) para poder probarlas sin el reloj.

import { IsoDate } from '@core/Models/Shared/api-types.model';
import { RealtimeEventType, RealtimeMessage } from '@core/Models/Shared/realtime.model';

// Espera tras el último evento antes de recargar: una ráfaga (pedidos de una ruta, despacho
// múltiple, varias usuarias a la vez) se resuelve con una sola recarga
export const REALTIME_DEBOUNCE_MS = 400;

// Respaldo sin conexión en vivo (lo que hacía el tablero antes del tiempo real)
export const OFFLINE_REFRESH_MS = 60_000;
// Respaldo con la conexión en vivo
export const LIVE_REFRESH_MS = 5 * 60_000;

// ¿El mensaje obliga a recargar el día `day`? Un RESYNC siempre; un cambio de pedidos, si
// afecta ese día (o si no dice cuál)
export function affectsBoardDay(message: RealtimeMessage, day: IsoDate): boolean {
	if (message.type === RealtimeEventType.RESYNC) return true;
	const dates = message.data.dates ?? [];
	return dates.length === 0 || dates.includes(day);
}

// ¿Toca el refresco automático de respaldo?
export function autoRefreshDue(lastUpdated: Date | null, now: number, live: boolean): boolean {
	if (lastUpdated === null) return true;
	return now - lastUpdated.getTime() >= (live ? LIVE_REFRESH_MS : OFFLINE_REFRESH_MS);
}
