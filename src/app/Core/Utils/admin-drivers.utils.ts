// ==================================================
// Panel de administración · Domiciliarios y asignaciones (lógica pura)
// ==================================================
// Un domiciliario es persona + usuario + rol VENDEDOR. Cada asignación es la pareja
// domiciliario + vehículo con su código de 2 dígitos (el vendedor en Siigo): un
// domiciliario tiene un código por cada vehículo que maneja.
//
// Credenciales: al crear, la API arma el usuario "us" + documento con el documento como
// contraseña. Las contraseñas se guardan con hash: no se consultan, se restablecen (al
// documento o a una nueva) y el formulario muestra en ese momento la que quedó.

import {
	DriverAdminFilters,
	DriverAdminRow,
	DriverAssignment,
	DriverCreate,
	DriverUpdate,
} from '@core/Models/CoreModule/driver.model';
import { Vehicle } from '@core/Models/ParametersModule/parameters.model';
import { normalizeText } from './text.utils';

export const MAX_DRIVER_NAME_LENGTH = 100;
export const DRIVER_PHONE_DIGITS = 10;
export const SELLER_CODE_DIGITS = 2;

// Mismas reglas que app/schemas/coreModule/driver_schema.py
export const DOCUMENT_MIN_DIGITS = 5;
export const DOCUMENT_MAX_DIGITS = 15;
export const DRIVER_USERNAME_PREFIX = 'us';
export const USERNAME_MAX_LENGTH = 50;
export const PASSWORD_MIN_LENGTH = 5;
export const PASSWORD_MAX_LENGTH = 72;
const DOCUMENT = new RegExp(`^\\d{${DOCUMENT_MIN_DIGITS},${DOCUMENT_MAX_DIGITS}}$`);
const USERNAME = new RegExp(`^[a-z0-9._-]{3,${USERNAME_MAX_LENGTH}}$`);

// ----- Filtros -----
export const DEFAULT_DRIVER_FILTERS: DriverAdminFilters = { search: '', active: true };

export function hasCustomDriverFilters(filters: DriverAdminFilters): boolean {
	return filters.search !== DEFAULT_DRIVER_FILTERS.search || filters.active !== DEFAULT_DRIVER_FILTERS.active;
}

// ----- Formulario del domiciliario -----
export interface DriverDraft {
	name: string;
	lastName: string;
	document: string; // solo dígitos
	username: string; // solo al editar (al crear lo arma la API)
	phone: string; // solo dígitos
	email: string;
}

export const EMPTY_DRIVER: DriverDraft = { name: '', lastName: '', document: '', username: '', phone: '', email: '' };

export type DriverErrors = Partial<Record<keyof DriverDraft, string>>;

// Validación básica; la API valida el correo con más rigor (EmailStr)
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function draftFromDriver(driver: DriverAdminRow | null): DriverDraft {
	if (!driver) return { ...EMPTY_DRIVER };
	return {
		name: driver.name,
		lastName: driver.last_name,
		document: driver.document_number ?? '',
		username: driver.username,
		phone: driver.phone ?? '',
		email: driver.email ?? '',
	};
}

// Usuario que la API le da al crearlo: "us" + documento
export function driverUsername(document: string): string {
	return `${DRIVER_USERNAME_PREFIX}${document.trim()}`;
}

// Al editar el usuario se guarda en minúsculas y sin espacios (igual que la API)
export function normalizeUsername(username: string): string {
	return username.trim().toLowerCase();
}

// `isEdit`: al crear el documento es obligatorio y el usuario no se escribe; al editar el
// documento es opcional (los creados antes no lo tienen) y el usuario es obligatorio
export function driverErrors(draft: DriverDraft, isEdit = false): DriverErrors {
	const errors: DriverErrors = {};
	const required = (value: string, label: string): string | undefined => {
		const text = value.trim();
		if (!text) return `Escribe el ${label}.`;
		if (text.length > MAX_DRIVER_NAME_LENGTH) return `Máximo ${MAX_DRIVER_NAME_LENGTH} caracteres.`;
		return undefined;
	};
	const name = required(draft.name, 'nombre');
	if (name) errors.name = name;
	const lastName = required(draft.lastName, 'apellido');
	if (lastName) errors.lastName = lastName;
	const document = draft.document.trim();
	if (!document && !isEdit) errors.document = 'Escribe el número de documento.';
	else if (document && !DOCUMENT.test(document)) {
		errors.document = `Solo dígitos, de ${DOCUMENT_MIN_DIGITS} a ${DOCUMENT_MAX_DIGITS}.`;
	}
	if (isEdit) {
		const username = normalizeUsername(draft.username);
		if (!username) errors.username = 'Escribe el usuario.';
		else if (!USERNAME.test(username)) {
			errors.username = `De 3 a ${USERNAME_MAX_LENGTH}: letras minúsculas sin tildes, números, punto, guion o guion bajo.`;
		}
	}
	if (draft.phone && draft.phone.length !== DRIVER_PHONE_DIGITS) {
		errors.phone = `El teléfono debe tener ${DRIVER_PHONE_DIGITS} dígitos.`;
	}
	if (draft.email.trim() && !EMAIL.test(draft.email.trim())) errors.email = 'Escribe un correo válido.';
	return errors;
}

export function hasDriverErrors(errors: DriverErrors): boolean {
	return Object.keys(errors).length > 0;
}

// Los opcionales vacíos se envían como null
export function toDriverCreate(draft: DriverDraft): DriverCreate {
	return {
		name: draft.name.trim(),
		last_name: draft.lastName.trim(),
		document_number: draft.document.trim(),
		phone: draft.phone || null,
		email: draft.email.trim() || null,
	};
}

// Solo lo que cambió (PATCH parcial). Nombre y apellido se guardan en mayúsculas.
export function driverChanges(driver: DriverAdminRow, draft: DriverDraft): DriverUpdate {
	const next = toDriverCreate(draft);
	const changes: DriverUpdate = {};
	if (next.name.toUpperCase() !== driver.name) changes.name = next.name;
	if (next.last_name.toUpperCase() !== driver.last_name) changes.last_name = next.last_name;
	const document = next.document_number || null;
	if (document !== driver.document_number) changes.document_number = document;
	const username = normalizeUsername(draft.username);
	if (username !== driver.username) changes.username = username;
	if ((next.phone ?? null) !== driver.phone) changes.phone = next.phone ?? null;
	if ((next.email ?? null) !== driver.email) changes.email = next.email ?? null;
	return changes;
}

export function hasDriverChanges(changes: DriverUpdate): boolean {
	return Object.keys(changes).length > 0;
}

// ----- Contraseña (restablecer) -----
export function passwordError(password: string): string | undefined {
	if (password.length < PASSWORD_MIN_LENGTH) return `Mínimo ${PASSWORD_MIN_LENGTH} caracteres.`;
	if (password.length > PASSWORD_MAX_LENGTH) return `Máximo ${PASSWORD_MAX_LENGTH} caracteres.`;
	return undefined;
}

export function driverFullName(driver: Pick<DriverAdminRow, 'name' | 'last_name'>): string {
	return `${driver.name} ${driver.last_name}`;
}

// ----- Asignaciones -----
export function isSellerCode(code: string): boolean {
	return new RegExp(`^\\d{${SELLER_CODE_DIGITS}}$`).test(code);
}

// Ordenadas por código
export function upsertAssignment(rows: readonly DriverAssignment[], row: DriverAssignment): DriverAssignment[] {
	return [...rows.filter((r) => r.id_user_vehicle !== row.id_user_vehicle), row].sort((a, b) => a.code.localeCompare(b.code));
}

export function removeAssignment(rows: readonly DriverAssignment[], idUserVehicle: number): DriverAssignment[] {
	return rows.filter((row) => row.id_user_vehicle !== idUserVehicle);
}

// Vehículos activos que el domiciliario aún no tiene (una asignación por pareja). Con
// `keep`, se conserva ese vehículo (el de la asignación que se está editando).
export function availableVehicles(vehicles: readonly Vehicle[], rows: readonly DriverAssignment[], keep?: number): Vehicle[] {
	const taken = new Set(rows.map((row) => row.id_vehicle));
	return vehicles
		.filter((vehicle) => vehicle.active && (vehicle.id_vehicle === keep || !taken.has(vehicle.id_vehicle)))
		.sort((a, b) => normalizeText(a.name).localeCompare(normalizeText(b.name)));
}

// ¿Se puede cambiar código / vehículo o borrar? Solo si nunca se usó y no es la del
// vendedor por defecto (la API lo valida igual)
export function isEditableAssignment(row: DriverAssignment): boolean {
	return !row.in_use && !row.is_default;
}

// "28, 45, 51" o "Sin asignaciones"
export function codesText(codes: readonly string[]): string {
	return codes.length > 0 ? codes.join(', ') : 'Sin asignaciones';
}
