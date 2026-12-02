# Guía: cómo agregar una acción sobre una reserva (MVP)

Recorrido completo, archivo por archivo, para agregar una acción del conductor
sobre una reserva ya hecha (ej.: **cambiar el auto**, cambiar horario, agregar
nota...). Sigue el mismo camino que `cancelar`, que es el mejor modelo a copiar.

```
Front: botón en tarjeta → padre abre modal → modal confirma → padre llama al servicio
       → HTTP PATCH /api/reservas/:id/<accion>
Back:  ruta → (validator) → controller → service (transacción + validaciones + UPDATE)
       → devuelve la reserva → front recarga la lista
```

> Archivo local, ignorado por git (`/GUIA-MVP.md` en `.gitignore`).

---

## BACKEND (`Back/src/`)

### 1. Ruta — `routes/reserva.routes.js`

```js
router.patch('/:id/cambiar-auto', ...soloConductor, validate(validarCambioAuto), reservaController.cambiarAuto);
```

- Va **antes** de rutas genéricas si hubiera conflicto (`/mi-reputacion` va antes de `/:id`).
- Nombre en kebab-case como las demás (`/cancelar`, `/mi-reputacion`).
- `validate(...)` es opcional para el MVP, pero si llega un body conviene.

### 2. Validator (opcional) — `validators/reserva.validator.js`

```js
export function validarCambioAuto(body) {
  return campos(body).uuid('id_vehiculo', body.id_vehiculo).resultado();
}
```

Importarlo en la ruta: `import { validarAcceso, validarReserva, validarCambioAuto } from '../validators/reserva.validator.js';`

### 3. Controller — `controllers/reserva.controller.js`

```js
/** PATCH /api/reservas/:id/cambiar-auto (conductor) */
export const cambiarAuto = asyncHandler(async (req, res) => {
  const reserva = await reservaService.cambiarAuto(req.params.id, req.usuario.id, req.body.id_vehiculo);
  res.json({ reserva });
});
```

⚠️ El nombre que llamás (`reservaService.X`) tiene que ser **exactamente** el que
exportás en el service. Con `import * as`, si no existe no falla al arrancar:
falla recién con el request (`X is not a function` → 500).

### 4. Service — `services/reserva/reserva.service.js`

Copiar la estructura de `cancelar` (está en el mismo archivo):

```js
export async function cambiarAuto(idReserva, idConductor, idVehiculo) {
  return withTransaction(async (client) => {
    // 1) Traer y bloquear la reserva. Todo lo que necesites, en UN solo SELECT.
    const { rows } = await client.query(
      `SELECT r.id_reserva, r.id_conductor, r.estado, r.inicio, r.fin, c.id_tipo_vehiculo
         FROM reserva r
         JOIN cochera c ON c.id_cochera = r.id_cochera
        WHERE r.id_reserva = $1
        FOR UPDATE OF r`,
      [idReserva],
    );

    // 2) Validaciones (copiadas de cancelar)
    const reserva = rows[0];
    if (!reserva) throw ApiError.notFound('La reserva no existe');
    if (reserva.id_conductor !== idConductor) throw ApiError.forbidden('La reserva pertenece a otro conductor');
    if (reserva.estado === ESTADOS_RESERVA.ACTIVA) throw ApiError.conflict('La reserva ya esta en curso');
    if (!ESTADOS_VIGENTES.includes(reserva.estado)) throw ApiError.conflict(`La reserva ya esta ${reserva.estado.toLowerCase()}`);
    if (reserva.fin <= new Date()) throw ApiError.conflict('La reserva ya termino');

    // 3) Validaciones propias de la acción — reusar helpers de reserva-validaciones.js
    const vehiculo = await obtenerVehiculo(client, idVehiculo, idConductor); // dueño + activo + tipo
    if (vehiculo.id_tipo_vehiculo !== reserva.id_tipo_vehiculo) {
      throw ApiError.conflict('La cochera no admite el tipo de vehiculo seleccionado');
    }

    // 4) El cambio
    await client.query('UPDATE reserva SET id_vehiculo = $1 WHERE id_reserva = $2', [idVehiculo, idReserva]);

    // 5) Devolver la reserva como la ve el conductor
    return obtenerDetalle(client, idReserva, { conCodigo: true, vista: 'CONDUCTOR' });
  });
}
```

### Qué columna está en qué tabla (para no inventar)

| Tabla | Columnas útiles |
|---|---|
| `reserva` | id_reserva, id_conductor, **id_vehiculo**, **id_cochera**, inicio, fin, estado, codigo_acceso, modalidad, precio_total |
| `cochera` | id_cochera, **id_estacionamiento**, **id_tipo_vehiculo**, identificador, estado_actual |
| `estacionamiento` | id_estacionamiento, id_propietario, nombre, politica_cancelacion_horas, tarifas |
| `vehiculo` | id_vehiculo, id_conductor, **id_tipo_vehiculo**, patente, activo |

Cadena de JOIN: `reserva r → cochera c (c.id_cochera = r.id_cochera) → estacionamiento e (e.id_estacionamiento = c.id_estacionamiento)`.
Ver `db/tablas/*.sql` ante la duda.

### Helpers que ya existen (no reescribir)

- `reserva-validaciones.js`: `obtenerVehiculo`, `asegurarVehiculoLibre`, `bloquearCochera`, `asignarCochera`, `validarHorario`, `precioDe`.
- `reserva-estados.js`: `cambiarEstado` (solo para cambiar **estado**), `limiteIngreso`, `MENSAJE_NO_SHOW`.
- `middlewares/errorHandler.js` ya traduce errores de Postgres: `23P01` (solapamiento) → 409, `23503` (FK) → 400, `22P02` (uuid inválido) → 400.

---

## FRONTEND (`Front/src/app/`)

### 5. Servicio HTTP — `services/reserva.service.ts`

```ts
/** `PATCH /api/reservas/:id/cambiar-auto` */
cambiarAuto(id: Id, idVehiculo: Id): Observable<Reserva> {
  return this.http
    .patch<{ reserva: ReservaDto }>(`${this.ruta}/${id}/cambiar-auto`, { id_vehiculo: idVehiculo })
    .pipe(map(({ reserva }) => aReserva(reserva)));
}
```

La URL tiene que coincidir con la ruta del paso 1 (el interceptor agrega `/api`).

### 6. Modal — `pages/conductor/mis-reservas/reservas-vigentes/cambiar-auto/`

Copiar la carpeta `cancelar-reserva/` y adaptar.

`cambiar-auto.ts`:
```ts
@Component({
  selector: 'app-cambiar-auto',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Boton, Modal],
  templateUrl: './cambiar-auto.html',
  styleUrl: './cambiar-auto.css',
})
export class CambiarAuto {
  readonly reserva = input<ReservaDetallada | null>(null); // null = cerrado
  readonly cambiando = input(false);
  readonly error = input<string | null>(null);

  readonly cerrado = output<void>();
  readonly confirmar = output<Id>();                         // ← el tipo de lo que emite

  protected readonly vehiculos = toSignal(inject(VehiculoService).listarMisVehiculos(), { initialValue: [] });
}
```

`cambiar-auto.html`:
```html
<ui-modal titulo="Cambiar auto" [abierto]="reserva() !== null" (cerrado)="cerrado.emit()">
  @if (reserva(); as r) {
    <div class="detalle-modal">
      <select #auto>
        @for (v of vehiculos(); track v.id) {
          <option [value]="v.id" [selected]="v.id === r.vehiculo.id">{{ v.patente }}</option>
        }
      </select>
      @if (error(); as mensaje) {
        <p class="aviso-error" role="alert">{{ mensaje }}</p>
      }
      <ui-boton [cargando]="cambiando()" (presionado)="confirmar.emit(auto.value)">Cambiar auto</ui-boton>
    </div>
  }
</ui-modal>
```

### 7. Botón en la tarjeta — `reservas-vigentes/tarjeta-proxima/`

`.ts`: `readonly cambiarAuto = output<ReservaDetallada>();`

`.html` (dentro de `<div class="acciones">`, y si corresponde dentro de `@if (cancelable())`):
```html
<button type="button" class="boton-cancelar" (click)="cambiarAuto.emit(r)">Cambiar auto</button>
```
⚠️ Revisar el **texto** del botón si lo copiás de otro.

### 8. Padre (el que maneja el modal) — `reservas-vigentes/reservas-vigentes.ts` + `.html`

`.ts`:
```ts
import { CambiarAuto } from './cambiar-auto/cambiar-auto';

@Component({
  // ⚠️ CLAVE: agregarlo al array imports DEL COMPONENTE QUE USA <app-cambiar-auto> en su html
  imports: [TarjetaEnCurso, TarjetaProxima, CancelarReserva, CambiarAuto, EstadoVacio, Boton, RouterLink],
})
export class ReservasVigentes {
  readonly autoCambiado = output<void>();
  protected readonly aCambiar = signal<ReservaDetallada | null>(null);
  protected readonly cambiando = signal(false);
  protected readonly errorCambiar = signal<string | null>(null);

  protected confirmarCambio(idVehiculo: Id): void {
    const reserva = this.aCambiar();
    if (!reserva) return;
    this.cambiando.set(true);
    this.errorCambiar.set(null);
    this.servicio.cambiarAuto(reserva.id, idVehiculo).subscribe({
      next: () => { this.cambiando.set(false); this.aCambiar.set(null); this.autoCambiado.emit(); },
      error: (e: Error) => { this.cambiando.set(false); this.errorCambiar.set(e.message); },
    });
  }
}
```

`.html`:
```html
<app-tarjeta-proxima
  [reserva]="reserva"
  ...
  (cambiarAuto)="errorCambiar.set(null); aCambiar.set($event)"
/>

<app-cambiar-auto
  [reserva]="aCambiar()"
  [cambiando]="cambiando()"
  [error]="errorCambiar()"
  (cerrado)="aCambiar.set(null)"
  (confirmar)="confirmarCambio($event)"
/>
```

### 9. Recargar la lista — `mis-reservas/mis-reservas.html`

```html
<app-reservas-vigentes [reservas]="vigentes()" (cancelada)="alCancelar($event)" (autoCambiado)="recurso.reload()" />
```

---

## Checklist final (errores que ya me pasaron)

- [ ] Controller llama al nombre **exacto** exportado por el service.
- [ ] Nada copiado que use variables de otra función (`permitido`, `vehiculo`, `cochera`...).
- [ ] El SQL usa columnas que existen en esa tabla (ver tabla de arriba) y los alias del `FOR UPDATE OF x` existen.
- [ ] Nada hardcodeado (ids fijos): el dato llega en `req.body`.
- [ ] El componente nuevo está en el `imports: [...]` del componente **padre** que lo usa en el html.
- [ ] `output<T>()` con el tipo correcto (si `$event` sale como `Event`, Angular no reconoce el componente → falta en `imports`).
- [ ] Texto de botones / títulos / comentarios actualizados (no "Cancelar" copiado).
- [ ] El padre escucha el output de la tarjeta y renderiza el modal.

## Si "no carga" y no hay errores en las terminales

1. **F12 → Console**: los errores del navegador NO salen en la terminal de `ng serve`.
2. **F12 → Network**: ver si el request sale, a qué URL, y qué responde (status + body con `error.message`).
3. **Terminal del back**: morgan imprime cada request (`PATCH /api/reservas/... 500`). Si no aparece, el request nunca llegó.
4. La terminal de `ng serve` solo muestra errores de **compilación**.
5. Probar el endpoint solo, sin front (logueado, desde la consola del navegador):
   ```js
   fetch('/api/reservas/<ID>/cambiar-auto', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id_vehiculo: '<ID_AUTO>' }) }).then(r => r.json()).then(console.log)
   ```
