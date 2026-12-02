import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Boton, Chip, Modal } from '@app/components/ui';
import {
  ReservaDetallada,
} from '@app/models';
import { CalificacionService } from '@app/services/calificacion.service';

const COMENTARIO_MAX = 300;

/**
 * Modal "Calificar conductor": el propietario le pone de 1 a 5 estrellas al
 * conductor de una reserva finalizada o ausente, con etiquetas rapidas y un
 * comentario opcional. Una sola vez por reserva.
 */
@Component({
  selector: 'app-indicacion',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Boton, Chip, Modal, FormsModule],
  template: `
    <ui-modal titulo="indicacion" [abierto]="reserva() !== null" (cerrado)="cerrar()">
      @if (reserva(); as r) {
        <form class="flex flex-col gap-4" (ngSubmit)="enviar(r)">
          <p class="text-[13.5px] text-grafito">
            Dar Indicacinoes
          </p>

      
          <label class="campo">
            <span class="label-campo">Comentario (opcional)</span>
            <textarea
              name="comentario"
              rows="3"
              class="rounded-control border border-borde bg-papel px-3.5 py-3 text-[14px] text-tinta
                     placeholder:text-humo focus:border-acento focus:outline-none"
              [maxLength]="comentarioMax"
              [ngModel]="comentario()"
              (ngModelChange)="comentario.set($event)"
            ></textarea>
            <span class="campo-ayuda num-tabular">{{ comentario().length }}/{{ comentarioMax }}</span>
          </label>

          @if (error(); as mensaje) {
            <p class="text-[13px] text-ocupada" role="alert">{{ mensaje }}</p>
          }

          <ui-boton tipo="submit" variante="primario" [bloque]="true" [cargando]="enviando()">
            Guardar calificación
          </ui-boton>
        </form>
      }
    </ui-modal>
  `,
})
export class DarIndicacion {
  private readonly calificaciones = inject(CalificacionService);

  /** null = cerrado. */
  readonly reserva = input<ReservaDetallada | null>(null);
  readonly cerrado = output<void>();
  readonly indicacion = output<void>();

  protected readonly comentarioMax = COMENTARIO_MAX;

  protected readonly comentario = signal('');
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);


  /** Guarda la calificacion del conductor (estrellas, etiquetas y comentario). */
  protected enviar(reserva: ReservaDetallada): void {
    if ( this.enviando()) return;
    this.enviando.set(true);
    this.error.set(null);
    this.calificaciones
      .darIndicacion(reserva.id, {
        comentario: this.comentario(),
      })
      .subscribe({
        next: () => {
          this.enviando.set(false);
          this.limpiar();
          this.indicacion.emit();
        },
        error: (e: Error) => {
          this.enviando.set(false);
          this.error.set(e.message);
        },
      });
  }

  protected cerrar(): void {
    this.limpiar();
    this.cerrado.emit();
  }

  /** Vuelve el formulario a su estado inicial. */
  private limpiar(): void {
    this.comentario.set('');
    this.error.set(null);
  }
}
