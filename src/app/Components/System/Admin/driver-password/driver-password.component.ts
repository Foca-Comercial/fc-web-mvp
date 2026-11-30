// ==================================================
// Componente: <app-driver-password>
// ==================================================
// Restablece la contraseña de un domiciliario (PUT /drivers/admin/{id_user}/password):
// a su número de documento o a una nueva que escribe el administrador. Las contraseñas
// se guardan con hash y no se pueden consultar: por eso, al restablecer, se muestra aquí
// la que quedó para entregársela. La API cierra sus sesiones abiertas.
//
// Vive dentro del modal de edición (<dialog>): errores y resultado van en línea.

import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { DriverAdminRow } from '@core/Models/CoreModule/driver.model';
import { DriverService } from '@core/Service/CoreModule/driver.service';
import { PASSWORD_MAX_LENGTH, passwordError } from '@core/Utils/admin-drivers.utils';
import { describeApiError, parseApiErrorAsync } from '@core/Utils/api-error.utils';

type PasswordMode = 'document' | 'custom';

interface ResetResult {
	username: string;
	password: string;
}

@Component({
	selector: 'app-driver-password',
	changeDetection: ChangeDetectionStrategy.OnPush,
	templateUrl: './driver-password.component.html',
})
export class DriverPasswordComponent {
	private readonly drivers = inject(DriverService);

	readonly driver = input.required<DriverAdminRow>();

	protected readonly maxLength = PASSWORD_MAX_LENGTH;

	// Sin documento registrado solo se puede escribir una nueva
	protected readonly hasDocument = computed(() => this.driver().document_number !== null);
	protected readonly mode = signal<PasswordMode | null>(null);
	protected readonly effectiveMode = computed<PasswordMode>(() => this.mode() ?? (this.hasDocument() ? 'document' : 'custom'));
	protected readonly password = signal('');
	protected readonly error = computed(() => (this.effectiveMode() === 'custom' ? passwordError(this.password()) : undefined));

	protected readonly submitted = signal(false);
	protected readonly saving = signal(false);
	protected readonly serverErrors = signal<string[]>([]);
	protected readonly result = signal<ResetResult | null>(null);

	protected setMode(mode: PasswordMode): void {
		this.mode.set(mode);
		this.submitted.set(false);
		this.result.set(null);
	}

	protected setPassword(value: string): void {
		this.password.set(value);
		this.result.set(null);
	}

	protected async reset(): Promise<void> {
		this.submitted.set(true);
		if (this.saving() || this.error()) return;

		const driver = this.driver();
		const custom = this.effectiveMode() === 'custom';
		const password = custom ? this.password() : (driver.document_number ?? '');
		this.saving.set(true);
		this.serverErrors.set([]);
		this.result.set(null);
		try {
			await firstValueFrom(this.drivers.resetPassword(driver.id_user, custom ? { password } : {}), { defaultValue: undefined });
			this.result.set({ username: driver.username, password });
			this.password.set('');
			this.submitted.set(false);
		} catch (error) {
			this.serverErrors.set(describeApiError(await parseApiErrorAsync(error)));
		} finally {
			this.saving.set(false);
		}
	}
}
