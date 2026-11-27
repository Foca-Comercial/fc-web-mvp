// ==================================================
// Entorno de producción
// ==================================================
// Reemplaza a environment.ts en `ng build` (ver fileReplacements en angular.json).
// TODO: definir la URL pública de la API cuando exista el despliegue. Si el frontend
// y la API quedan en dominios distintos, el backend debe configurar CORS.

export const environment = {
	production: true,
	apiUrl: '/api/v1',
	// Stream del tiempo real (SSE): DIRECTO a la API, no por el rewrite del static site de
	// Render, que agrupa la respuesta en bloques y retrasaría los eventos. Va con el Bearer en
	// el header (no usa la cookie), así que solo exige que la API tenga este front en
	// CORS_ORIGINS. Cambiar si cambia la URL pública de la API.
	realtimeApiUrl: 'https://fc-api-1ebq.onrender.com/api/v1',
};
