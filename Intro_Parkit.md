# Parkit: código generico

## Git

```bash
git switch development
git switch -c practica/nombre-nuevo      # branch nueva desde development
```

---

## 0. Pasos para una feature nueva (los 5 archivos)
```js
// 1) SERVICE BACK · Back/src/services/reserva/reserva.service.js (conductor)
//    o reserva-ciclo.service.js (propietario). query/ApiError ya importados.
export async function accion(idReserva, idUsuario, dato) {
  const { rows } = await query(
    `UPDATE reserva SET columna = $1
      WHERE id_reserva = $2 AND id_conductor = $3
      RETURNING *`,                                  // sin RETURNING, rows viene vacío
    [dato, idReserva, idUsuario],                    // mismo orden que los $
  );
  if (!rows[0]) throw ApiError.notFound('La reserva no existe');
  return rows[0];
}

// 2) CONTROLLER · Back/src/controllers/reserva.controller.js
//    reservaService = reserva.service.js · cicloService = reserva-ciclo.service.js
export const accion = asyncHandler(async (req, res) => {
  const reserva = await reservaService.accion(req.params.id, req.usuario.id, req.body.dato);
  res.json({ reserva });
});

// 3) RUTA · Back/src/routes/reserva.routes.js
router.patch('/:id/accion', ...soloConductor, reservaController.accion);   // GET si solo muestra

// PROBAR EL BACK antes del front (consola del navegador, ver §19)
```

```ts
// 4) SERVICE FRONT · Front/src/app/services/reserva.service.ts
accion(id: Id, dato: string): Observable<unknown> {
  return this.http.patch(`${this.ruta}/${id}/accion`, { dato });   // misma URL que la ruta; { dato } = req.body.dato
  // GET: this.http.get(`${this.ruta}/${id}/accion`, { params: { dato } })  → req.query.dato
}

// 5) COMPONENTE .ts (donde se ve la reserva)
import { FormsModule } from '@angular/forms';
import { ReservaService } from '@app/services/reserva.service';
// @Component → imports: [..., FormsModule]   · sumar inject, signal al import de '@angular/core'

private readonly reservasService = inject(ReservaService);
protected readonly dato = signal('');

protected accion(reserva: ReservaDetallada): void {
  this.reservasService.accion(reserva.id, this.dato()).subscribe({   // sin subscribe NO sale
    next: () => window.location.reload(),
    error: (e: Error) => alert(e.message),
  });
}
```

```html
<!-- 5) COMPONENTE .html · input arriba del @for, botón en la tarjeta/fila -->
<label class="campo">
  <span class="label-campo">Dato</span>
  <input [ngModel]="dato()" (ngModelChange)="dato.set($event)" />
</label>

<button type="button" (click)="accion(reserva)">Acción</button>
```

**Checklist:** nombre de la función igual en service ↔ controller · `reservaService` vs `cicloService` · URL igual front ↔ back · nombre del body igual (`dato`) · `RETURNING *` · `.subscribe` · `FormsModule` en imports · probar en Network.

# FRONT (Angular)

## 2. Service (HttpClient)

```ts
@Injectable({ providedIn: 'root' })
export class VehiculoService {
  private readonly http = inject(HttpClient);
  private readonly ruta = '/vehiculos';

  // GET lista (el back manda { vehiculos: [...] })
  listar(): Observable<Vehiculo[]> {
    return this.http
      .get<{ vehiculos: Vehiculo[] }>(this.ruta)
      .pipe(map(({ vehiculos }) => vehiculos));
  }
  
  // GET uno
  obtener(id: Id): Observable<Vehiculo> {
    return this.http
      .get<{ vehiculo: Vehiculo }>(`${this.ruta}/${id}`)
      .pipe(map(({ vehiculo }) => vehiculo));
  }

  // GET con filtros (?desde=...&hasta=...)
  buscar(desde: string, hasta: string): Observable<Vehiculo[]> {
    return this.http
      .get<{ vehiculos: Vehiculo[] }>(this.ruta, { params: { desde, hasta } })
      .pipe(map(({ vehiculos }) => vehiculos));
  }

  // POST
  crear(datos: NuevoVehiculo): Observable<Vehiculo> {
    return this.http
      .post<{ vehiculo: Vehiculo }>(this.ruta, datos)
      .pipe(map(({ vehiculo }) => vehiculo));
  }

  // PATCH
  actualizar(id: Id, cambios: CambiosVehiculo): Observable<Vehiculo> {
    return this.http
      .patch<{ vehiculo: Vehiculo }>(`${this.ruta}/${id}`, cambios)
      .pipe(map(({ vehiculo }) => vehiculo));
  }

  // DELETE
  eliminar(id: Id): Observable<Vehiculo> {
    return this.http
      .delete<{ vehiculo: Vehiculo }>(`${this.ruta}/${id}`)
      .pipe(map(({ vehiculo }) => vehiculo));
  }
}
```

## 3. subscribe

**Sin `.subscribe()` el pedido NO sale** (no aparece en Network).

```ts
// GENERICO (patron base): next = salio bien, error = el back respondio error
protected readonly resultado = signal<any>(null);
protected readonly error = signal<string | null>(null);

protected hacer(reserva: ReservaDetallada): void {
  this.resultado.set(null);          // limpiar lo anterior
  this.error.set(null);
  this.servicio.metodo(reserva.id, this.dato()).subscribe({
    next: (r) => this.resultado.set(r),           // o: window.location.reload()
    error: (e: Error) => this.error.set(e.message),   // o: alert(e.message)
  });
}
```

```html
@if (error(); as mensaje) { <p class="campo-error">{{ mensaje }}</p> }
```

- `e.message` = el texto del `ApiError` del back (el `errorInterceptor` ya lo saca). **No** usar `err.error?.message` (da `undefined`).
- MVP rapido: `next: () => window.location.reload()` y `error: (e: Error) => alert(e.message)`.

```ts
// simple (solo next, SIN manejar errores: si el back da 409 no se ve nada)
this.servicio.listar().subscribe((v) => this.vehiculos.set(v));


// navegar al terminar
this.servicio.crear(datos).subscribe({
  next: () => void this.router.navigate(['/conductor/vehiculos']),
});
```

## 4. signal / computed

```ts
guardada     = signal<boolean>(false);
busqueda     = signal<string>('');
usuarios     = signal<Usuario[]>([]);
seleccionado = signal<Estacionamiento | null>(null);

this.usuarios();                                              // leer
this.usuarios.set(lista);                                     // reemplazar
this.guardada.update((g) => !g);                              // invertir
this.usuarios.update((l) => [...l, nuevo]);                   // agregar
this.usuarios.update((l) => l.filter((u) => u.id !== id));    // sacar
this.usuarios.update((l) => l.map((u) => (u.id === id ? cambiado : u)));  // editar uno

// valor derivado de otros signals
total     = computed(() => this.usuarios().length);
filtrados = computed(() =>
  this.usuarios().filter((u) => u.nombre.toLowerCase().includes(this.busqueda().toLowerCase())),
);
```

## 5. rxResource (cargar sin subscribe)

```ts
protected readonly consulta = signal<{ texto: string }>({ texto: '' });

protected readonly recurso = rxResource({
  params: () => this.consulta(),                       // signal: si cambia, vuelve a pedir
  stream: ({ params }) => this.servicio.listar(params),
  defaultValue: [] as Estacionamiento[],
});
```

```html
@if (recurso.isLoading()) { <ui-cargando /> }
@for (e of recurso.value(); track e.id) { <p>{{ e.nombre }}</p> }
```

```ts
this.recurso.reload();     // volver a pedir
```

## 6. input / output

```ts
// hijo
readonly estacionamiento = input.required<Estacionamiento>();
readonly tamano = input<number>(24);
readonly cambio = output<boolean>();

this.cambio.emit(true);
```

```html
<!-- padre -->
<app-hijo [estacionamiento]="e" [tamano]="30" (cambio)="alCambiar($event)" />
```

```ts
// parametro de la URL como input (ruta 'reservar/:estacionamientoId')
readonly estacionamientoId = input.required<string>();
```

## 7. Template

```html
{{ usuario().nombre }}

@if (usuarios().length === 0) {
  <p>No hay usuarios</p>
} @else {
  <p>Total: {{ usuarios().length }}</p>
}

@for (u of usuarios(); track u.id) {
  <p>{{ u.nombre }}</p>
} @empty {
  <p>Sin resultados</p>
}

<button (click)="guardar()" [disabled]="cargando()">Guardar</button>
<button (click)="eliminar(u.id); $event.stopPropagation()">Borrar</button>

<ui-icono nombre="corazon" [tamano]="30" [relleno]="guardada()" />

<p [class.activo]="guardada()">...</p>

<a routerLink="/conductor/vehiculos">Mis vehículos</a>
<a [routerLink]="['/conductor/reservar', e.id]">Reservar</a>

<!-- input atado a un signal (imports: [FormsModule]) --> 

<input [ngModel]="busqueda()" (ngModelChange)="busqueda.set($event)" />

{{ reserva.inicio | date: 'dd/MM/yyyy HH:mm' }}
```

## 8. Formulario reactivo

```ts
// imports: [ReactiveFormsModule]
private readonly fb = inject(FormBuilder);

protected readonly form = this.fb.nonNullable.group({
  patente: ['', [Validators.required, Validators.minLength(5)]],
  marca: [''],
});

guardar(): void {
  if (this.form.invalid) {
    this.form.markAllAsTouched();
    return;
  }
  this.servicio.crear(this.form.getRawValue()).subscribe({ ... });
}
```

```html
<form [formGroup]="form" (ngSubmit)="guardar()">
  <input type="text" formControlName="patente" />
  @if (form.controls.patente.invalid && form.controls.patente.touched) {
    <p>Patente inválida</p>
  }
  <button type="submit">Guardar</button>
</form>
```

## 9. Navegar

```ts
private readonly router = inject(Router);

void this.router.navigate(['/conductor/vehiculos']);
void this.router.navigate(['/conductor/reservar', id]);
void this.router.navigate([], { queryParams: { estado }, replaceUrl: true });
```

## 10. Pestaña nueva

```ts
// 1) app.routes.ts, dentro de los children del rol
{
  path: 'likes',                                   // → /conductor/likes
  title: 'Parkit · Likes',
  loadComponent: () => import('./pages/conductor/likes/likes').then((m) => m.Likes),
},

// 2) layouts/layout-app/layout-app.ts, lista NAVEGACION
CONDUCTOR: [
  { ruta: '/conductor/likes', etiqueta: 'Likes', icono: 'corazon' },
],
```

---

# BACK (Node / Express / SQL)

## 11. req.params / req.query / req.body

Son las **tres formas en que el front le manda datos al back**. Lo que cambia es **dónde viaja el dato** en el pedido, y eso define cómo lo mandás y cómo lo leés.

```
/api/admin/usuarios/abc-123
                    └──┬──┘  PARAMS: es parte del camino (ruta '/usuarios/:id')

/api/estadisticas/propietario?desde=2026-11-01&hasta=2026-11-10
                             └───────────────┬───────────────┘  QUERY: todo lo que va después del ?

BODY: no se ve en la URL, viaja "adentro" como JSON (POST / PUT / PATCH)
```

### req.params: QUÉ recurso

- Va **en el camino** de la URL.
- Se **declara en la ruta** con `:`. El nombre después de los `:` es el que usás para leerlo.
- Es **obligatorio**: si falta, la URL no coincide con la ruta.

```js
router.get('/usuarios/:idUsuario', ...)
req.params.idUsuario                  // ✅
req.params.id                         // ❌ undefined (el nombre no coincide)
```

### req.query: CÓMO filtrar

- Va **después del `?`**, como `clave=valor` separados por `&`.
- **No se declara** en la ruta. Son **opcionales**: si no vienen, valen `undefined`.
- Se usa para filtros, búsquedas, paginación y orden.

```js
// GET /api/estadisticas/propietario?desde=2026-11-01&hasta=2026-11-10
router.get('/propietario', (req, res) => {
  const { desde, hasta } = req.query;   // '2026-11-01', '2026-11-10'
});
```

### req.body: CON QUÉ datos

- **No se ve en la URL**. Viaja como JSON adentro del pedido.
- Solo en **POST, PUT y PATCH**. Un **GET no lleva body**.

```js
// POST /api/vehiculos con { "patente": "AB123CD" }
router.post('/', ...soloConductor, (req, res) => {
  const { patente } = req.body;
});
```

### req.usuario: QUIÉN lo pide (no es ninguno de los tres)

- Lo crea `authenticate` a partir de la cookie. **No lo manda el front.**
- Para saber quién hace el pedido, usá **siempre** `req.usuario.id`.

### Se combinan

```js
// PATCH /api/admin/usuarios/abc-123   con body { "suspendido": true }
router.patch('/usuarios/:id', (req, res) => {
  const idUsuario  = req.params.id;          // QUÉ usuario  → params
  const suspendido = req.body.suspendido;    // CON QUÉ dato → body
  const idAdmin    = req.usuario.id;         // QUIÉN lo pide → cookie
});
```

### Cómo lo manda Angular

```ts
this.http.get(`/admin/usuarios/${id}`);                                  // params
this.http.get('/estadisticas/propietario', { params: { desde, hasta } }); // query
this.http.post('/vehiculos', { patente });                               // body
this.http.patch(`/admin/usuarios/${id}`, { suspendido: true });          // params + body
```

> En Angular la opción se llama `params`, pero arma la **query**: en el back se lee con `req.query`.

### Cómo elegir

- **¿Qué recurso?** (un id) → **params**
- **¿Cómo lo filtro, ordeno o pagino?** → **query**
- **¿Con qué datos lo creo o lo edito?** → **body**
- **¿Quién lo pide?** → **req.usuario**

params y query **siempre llegan como string**: `Number(req.query.pagina)`.

## 12. Rutas (`routes/x.routes.js`)

```js
import { Router } from 'express';

import * as vehiculoController from '../controllers/vehiculo.controller.js';
import { soloConductor } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { validarVehiculo } from '../validators/vehiculo.validator.js';

const router = Router();

router.get('/tipos', vehiculoController.listarTipos);                    // público
router.get('/', ...soloConductor, vehiculoController.listarMios);
router.post('/', ...soloConductor, validate(validarVehiculo), vehiculoController.crear);
router.patch('/:id', ...soloConductor, vehiculoController.actualizar);
router.delete('/:id', ...soloConductor, vehiculoController.eliminar);

export default router;
```

```js
// porteros (middlewares/auth.js), siempre con "..."
...soloConductor
...soloPropietario
...soloAdmin
...conductorOPropietario

router.use(...soloAdmin);                                // todo el archivo de una

validate(validarFiltro, 'query')                         // valida req.query en vez del body
```

## 13. Controller (`controllers/x.controller.js`)

```js
/** GET /api/vehiculos */
export const listarMios = asyncHandler(async (req, res) => {
  const vehiculos = await vehiculoService.listarPorConductor(req.usuario.id);
  res.json({ vehiculos });
});


```

## 14. Queries (`services/x.service.js`)

```js
import { query, withTransaction } from '../config/database.js';
import { ApiError } from '../utils/ApiError.js';
```

**SELECT lista**

```js
export async function listarPorConductor(idConductor) {
  const { rows } = await query(
    `SELECT id_vehiculo, patente, marca, modelo
       FROM vehiculo
      WHERE id_conductor = $1 AND activo = TRUE
      ORDER BY patente`,
    [idConductor],
  );
  return rows;
}
```

**SELECT uno (404 si no está)**

```js
export async function obtener(idVehiculo, idConductor) {
  const { rows } = await query(
    'SELECT * FROM vehiculo WHERE id_vehiculo = $1 AND id_conductor = $2',
    [idVehiculo, idConductor],
  );
  if (!rows[0]) throw ApiError.notFound('Vehiculo no encontrado');
  return rows[0];
}
```

**SELECT con JOIN y AS**

```js
const { rows } = await query(
  `SELECT v.id_vehiculo AS id, v.patente, t.nombre AS tipo_vehiculo
     FROM vehiculo v
     JOIN tipo_vehiculo t ON t.id_tipo_vehiculo = v.id_tipo_vehiculo
    WHERE v.id_conductor = $1`,
  [idConductor],
);
```

**SELECT entre fechas**

```js
const { rows } = await query(
  `SELECT * FROM reserva
    WHERE id_conductor = $1 AND inicio >= $2 AND inicio < $3
    ORDER BY inicio DESC`,
  [idConductor, desde, hasta],
);
```

**¿Existe? / contar / sumar**

```js
const { rows } = await query('SELECT 1 FROM vehiculo WHERE patente = $1 LIMIT 1', [patente]);
const existe = rows.length > 0;

const { rows } = await query(
  'SELECT COUNT(*)::int AS total FROM reserva WHERE id_conductor = $1',
  [idConductor],
);
return rows[0].total;

const { rows } = await query(
  'SELECT COALESCE(SUM(monto), 0) AS total FROM reserva WHERE id_conductor = $1',
  [idConductor],
);
```

**Agrupar (ranking)**

```js
const { rows } = await query(
  `SELECT r.id_conductor, u.nombre, COUNT(*)::int AS reservas
     FROM reserva r
     JOIN usuario u ON u.id_usuario = r.id_conductor
    WHERE r.id_cochera = $1
    GROUP BY r.id_conductor, u.nombre 
    ORDER BY reservas DESC
    LIMIT 5`,
  [idCochera],
);// el group by junta todas las reservas del conductor con el mismo nombre
```

**INSERT**

```js
export async function crear(idConductor, datos) {
  const { rows } = await query(
    `INSERT INTO vehiculo (id_conductor, patente, marca)
     VALUES ($1, $2, $3)
     RETURNING *`,
    [idConductor, datos.patente, datos.marca ?? null],
  );
  return rows[0];
}
```

**UPDATE**

```js
export async function actualizar(idVehiculo, idConductor, cambios) {
  const { rows } = await query(
    `UPDATE vehiculo SET marca = $1, color = $2
      WHERE id_vehiculo = $3 AND id_conductor = $4
      RETURNING *`,
    [cambios.marca, cambiosw.color, idVehiculo, idConductor],
  );
  if (!rows[0]) throw ApiError.notFound('Vehiculo no encontrado');
  return rows[0];
}
```

**Alternar un boolean (toggle)**

```js
const { rows } = await query(
  'UPDATE usuario SET suspendido = NOT suspendido WHERE id_usuario = $1 RETURNING suspendido',
  [idUsuario],
);
return rows[0].suspendido;
```

**DELETE / baja lógica**

```js
await query('DELETE FROM like_estacionamiento WHERE id_conductor = $1 AND id_estacionamiento = $2', [
  idConductor,
  idEstacionamiento,
]);

const { rows } = await query(
  'UPDATE vehiculo SET activo = FALSE WHERE id_vehiculo = $1 AND id_conductor = $2 RETURNING *',
  [idVehiculo, idConductor],
);
```

**INSERT que no falla si ya existe**

```js
await query(
  `INSERT INTO like_estacionamiento (id_conductor, id_estacionamiento)
   VALUES ($1, $2)
   ON CONFLICT DO NOTHING`,
  [idConductor, idEstacionamiento],
);
```

**Transacción (varias queries, todas o ninguna)**

```js
export async function crear(idConductor, datos) {
  return withTransaction(async (client) => {
    await client.query('UPDATE vehiculo SET predeterminado = FALSE WHERE id_conductor = $1', [
      idConductor,
    ]);
    const { rows } = await client.query(
      'INSERT INTO vehiculo (id_conductor, patente) VALUES ($1, $2) RETURNING *',
      [idConductor, datos.patente],
    );
    return rows[0];
  });
}
```

## 15. Errores (ApiError)

```js
throw ApiError.badRequest('Datos invalidos');        // 400
throw ApiError.unauthorized('Falta iniciar sesion'); // 401
throw ApiError.forbidden('No autorizado');           // 403
throw ApiError.notFound('Reserva no encontrada');    // 404
throw ApiError.conflict('La patente ya existe');     // 409
```

## 16. Pertenencia (`services/pertenencia.js`)

```js
await vehiculoDelConductor(idVehiculo, idConductor);
await estacionamientoDelPropietario(idEstacionamiento, idPropietario);

// adentro de withTransaction
const reserva = await reservaDelConductor(client, idReserva, idConductor);
const reserva = await reservaDelPropietario(client, idReserva, idPropietario);
```


## 18. ALTER TABLE (`db/tablas/NN-x.sql`)

Va **debajo del `CREATE TABLE`** de esa tabla, y la columna también se suma adentro del `CREATE TABLE`. Siempre con `IF NOT EXISTS`: el archivo se corre cada vez que arranca el Back.

```sql
-- columna nueva (puede quedar vacía)
ALTER TABLE vehiculo ADD COLUMN IF NOT EXISTS color VARCHAR(30);

-- columna obligatoria: necesita DEFAULT (las filas que ya existen toman ese valor)
ALTER TABLE estacionamiento ADD COLUMN IF NOT EXISTS destacado BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE reserva ADD COLUMN IF NOT EXISTS veces_repetida INT NOT NULL DEFAULT 0;
ALTER TABLE reserva ADD COLUMN IF NOT EXISTS creada_en TIMESTAMPTZ NOT NULL DEFAULT now();

-- columna que apunta a otra tabla (clave foránea)
ALTER TABLE reserva ADD COLUMN IF NOT EXISTS id_reserva_origen UUID REFERENCES reserva (id_reserva);

-- varias columnas juntas
ALTER TABLE vehiculo
  ADD COLUMN IF NOT EXISTS color VARCHAR(30),
  ADD COLUMN IF NOT EXISTS kilometros INT;

-- sacar una columna
ALTER TABLE vehiculo DROP COLUMN IF EXISTS color;
```

**Tabla nueva** (p. ej. likes: una fila por conductor y estacionamiento)

```sql
CREATE TABLE IF NOT EXISTS like_estacionamiento (
  id_conductor       UUID NOT NULL REFERENCES usuario (id_usuario),
  id_estacionamiento UUID NOT NULL REFERENCES estacionamiento (id_estacionamiento),
  creado_en          TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (id_conductor, id_estacionamiento)
);
```



## 19. Probar una ruta desde la consola del navegador

```js
const r = await fetch('/api/estacionamientos/<id-estacionamiento>/tolerancia', {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ tolerancia: 15 }),
});
console.log(r.status, await r.json());
```

## 20. Input simple (signal + ngModel, sin `<form>`)
imports: [FormsModule],

```html
<div>
  <label>
    Tolerancia (minutos)
    <input type="number" [ngModel]="tolerancia()" (ngModelChange)="tolerancia.set($event)" />
  </label>
  <button type="button" (click)="cambiarTolerancia()">Guardar tolerancia</button>
</div>
```

## 21. Recargar la página

```ts
window.location.reload();      // recarga la página entera
this.recurso.reload();         // solo vuelve a pedir un rxResource
```

## 22. Fechas para mandar al back (`utils/instante.util.ts`)

```ts
import { desdeAhora, instante, instanteDeTexto } from '@app/utils/instante.util';

instante();                                   // ahora
instante({ hora: 8 });                        // hoy a las 8:00
instante({ mes: 10 });                        // 1 de octubre, 00:00
instante({ mes: 10, dia: 15, hora: 8 });      // 15 de octubre a las 8:00
instante({ dia: 1, sumar: { meses: -1 } });   // el 1 del mes pasado, 00:00

desdeAhora({ minutos: 30 });                  // dentro de 30 minutos
desdeAhora({ dias: -7 });                     // hace 7 días, a esta hora

instanteDeTexto('2026-11-15');                // el valor de un <input type="date">, a las 00:00


En curso (ACTIVA) │ GEFJRKR4 │ hoy 18:00–20:00, ingreso 18:05 │ Garage Once             │

PENDIENTE         │ 63XZ3UC9 │ mañana 27/11, 10:00–12:00      │ Garage Villa Crespo     │
 
CONFIRMADA        │ XPUNTBNV │ sábado 28/11, 15:00–17:00      │ Estacionamiento Gorriti
npm run db:mover-reserva -- XPUNTBNV ahora 
npm run db:mover-reserva -- XPUNTBNV 19:30
```

## 23. Restaurar la base local (si borré algo)

PowerShell, parado en `Back`:

```powershell
cd Back
$env:Path += ';C:\Program Files\PostgreSQL\17\bin'   # pg_restore/pg_dump (solo esta terminal)
npm run db:restaurar                                 # borra parkit_local y carga datos-locales/produccion.dump
```

- Termina con `[migrate] listo`. Después F5 en la app (o reiniciar el back).
- Se pierde lo cargado después de la copia.

**Actualizar la copia** (antes de empezar a trabajar):

```powershell
$env:Path += ';C:\Program Files\PostgreSQL\17\bin'
pg_dump --format=custom --file=datos-locales/produccion.dump ((Select-String '^DATABASE_URL=' .env.local).Line.Split('=',2)[1].Trim())
```

## 24. Probar SQL sin guardar (pgAdmin)

Un `DELETE`/`UPDATE` se guarda al instante (no hay Ctrl+Z). Para probar:

```sql
BEGIN;
DELETE FROM reserva WHERE ...;
SELECT * FROM reserva;     -- miro cómo quedó
ROLLBACK;                  -- lo deshace   (COMMIT; si estaba bien)
```

