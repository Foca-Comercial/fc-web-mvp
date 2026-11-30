// ==================================================
// Componente: <app-driver-form>
// ==================================================
// Datos del domiciliario: crea (POST /drivers/admin) o edita
// (PATCH /drivers/admin/{id_user}, solo lo que cambió). Al crear, el número de documento
// es obligatorio: la API arma el usuario "us" + documento con el documento como
// contraseña y le da el rol VENDEDOR (la vista muestra las credenciales para
// entregárselas). Al editar se puede cambiar el usuario; la contraseña se restablece
// aparte (<app-driver-password>). Los vehículos y códigos van en sus asignaciones.
//
// Se monta solo mientras el modal está abierto. Los errores de la API van en línea
// porque esto vive dentro de un <dialog> modal.

import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { NumericInputDirective } from '@core/Directives/numeric-input.directive';
import { DriverAdminRow } from '@core/Models/CoreModule/driver.model';
import { DriverService } from '@core/Service/CoreModule/driver.service';
import {
	DOCUMENT_MAX_DIGITS,
	DRIVER_PHONE_DIGITS,
	DriverDraft,
	MAX_DRIVER_NAME_LENGTH,
	USERNAME_MAX_LENGTH,
	draftFromDriver,
	driverChanges,
	driverErrors,
	driverUsername,
	hasDriverChanges,
	hasDriverErrors,
	toDriverCreate,
} from '@core/Utils/admin-drivers.utils';
import { describeApiError, parseApiErrorAsync } from '@core/Utils/api-error.utils';

@Component({
	selector: 'app-driver-form',
	imports: [NumericInputDirective],
	changeDetection: ChangeDetectionStrategy.OnPush,
	templateUrl: './driver-form.component.html',
})
export class DriverFormComponent {
	private readonly drivers = inject(DriverService);

	// null = domiciliario nuevo
	readonly driver = input<DriverAdminRow | null>(null);
	readonly saved = output<DriverAdminRow>();
	readonly cancelled = output<void>();

	protected readonly phoneDigits = DRIVER_PHONE_DIGITS;
	protected readonly maxName = MAX_DRIVER_NAME_LENGTH;
	protected readonly documentDigits = DOCUMENT_MAX_DIGITS;
	protected readonly maxUsername = USERNAME_MAX_LENGTH;

	protected readonly isEdit = computed(() => this.driver() !== null);
	protected readonly draft = linkedSignal<DriverDraft>(() => draftFromDriver(this.driver()));
	protected readonly errors = computed(() => driverErrors(this.draft(), this.isEdit()));

	// Al crear: las credenciales que tendrá (usuario "us" + documento, contraseña = documento)
	protected readonly newUsername = computed(() => {
		const document = this.draft().document.trim();
		return document ? driverUsername(document) : null;
	});
	// Al editar: sugerir "us" + documento si su usuario es otro (p. ej. los de antes)
	protected readonly suggestedUsername = computed(() => {
		const document = this.draft().document.trim();
		if (!this.isEdit() || !document || this.errors().document) return null;
		const suggestion = driverUsername(document);
		return suggestion !== this.draft().username.trim().toLowerCase() ? suggestion : null;
	});

	private readonly changes = computed(() => {
		const driver = this.driver();
		return driver ? driverChanges(driver, this.draft()) : null;
	});
	protected readonly unchanged = computed(() => {
		const changes = this.changes();
		return changes !== null && !hasDriverChanges(changes);
	});

	protected readonly submitted = signal(false);
	protected readonly saving = signal(false);
	protected readonly serverErrors = signal<string[]>([]);

	protected patchDraft(patch: Partial<DriverDraft>): void {
		this.draft.update((draft) => ({ ...draft, ...patch }));
	}

	protected async submit(): Promise<void> {
		this.submitted.set(true);
		if (this.saving() || hasDriverErrors(this.errors()) || this.unchanged()) return;

		const driver = this.driver();
		const changes = this.changes();
		this.saving.set(true);
		this.serverErrors.set([]);
		try {
			const row = await firstValueFrom(
				driver && changes ? this.drivers.update(driver.id_user, changes) : this.drivers.create(toDriverCreate(this.draft()))
			);
			this.saved.emit(row);
		} catch (error) {
			this.serverErrors.set(describeApiError(await parseApiErrorAsync(error)));
		} finally {
			this.saving.set(false);
		}
	}
}
