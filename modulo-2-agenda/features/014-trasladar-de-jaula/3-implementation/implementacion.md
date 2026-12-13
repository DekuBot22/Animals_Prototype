<!-- Feature M2-014 -->
# Implementación de Trasladar de jaula

**Módulo** M2 Agenda y Hospitalización

[Especificación](../1-functional/trasladar_de_jaula.md) · [Plan](../2-technical/plan.md) · [Casos de prueba](../4-testing/TC-014-trasladar-de-jaula.md)

## Archivos por capa

| Capa | Archivos y requisitos |
|---|---|
| Dominio | `traslado.ts` valida motivo, versión, destino, transición a infeccioso e instante del traslado. `hospitalizacion-cerrada.error.ts` y `misma-jaula.error.ts` definen los 409 de la feature. `tramo.ts` admite el motivo del traslado. FR-001 a FR-004, T003 y T004. |
| Puertos | `trasladar-de-jaula.use-case.ts` define el contrato del servicio. `traslado.repository.port.ts` define la lectura, los bloqueos y las escrituras de la estancia. T005. |
| Aplicación | `trasladar-de-jaula.service.ts` valida la estancia antes de consultar la ficha de M1, repite las validaciones bajo bloqueo y ejecuta el traslado con un solo instante. FR-001 a FR-004, T012, T014 y T015. |
| Persistencia | `prisma-traslado.repository.ts` lee y bloquea la estancia por clínica y sede, lee y cierra el tramo, y actualiza versión y auditoría. `prisma-tramo-hospitalizacion.repository.ts` reutiliza la inserción y la traducción del índice único. FR-001, FR-004, NFR-001 y T006. |
| HTTP y configuración | `trasladar-de-jaula.controller.ts` agrega el POST, aplica los guards y documenta OpenAPI. `hospitalizacion.module.ts` enlaza el servicio y el acceso a datos. T002, T012 y T016. |
| Frontend | `api/hospitalizacion.ts` agrega la llamada de traslado. `ConsultarTableroDeHospitalizacionPage.tsx` monta el botón y el componente. `components/TrasladarDeJaula.tsx` consulta el detalle y la disponibilidad por área, envía el traslado y recarga. T013. |
| Pruebas | Se agregaron `trasladar-de-jaula.service.spec.ts`, `trasladar-de-jaula.e2e-spec.ts`, `trasladar-de-jaula.repository.spec.ts`, `test/support/traslados.ts` y `TrasladarDeJaula.test.tsx`. T007 a T011, T013 a T018 y T020. |

## Recorrido

1. El POST valida la sede activa, el rol y los datos. El servicio consulta la estancia por clínica, sede e identificador y valida existencia, alta y versión. Si todo coincide, pide la ficha a M1 y utiliza el tamaño.
2. La transacción bloquea primero la estancia por clínica y sede y vuelve a comprobar su presencia, estado y versión. Lee el tramo abierto y valida la transición del estado infeccioso. Después rechaza la misma jaula, toma el bloqueo de la jaula destino y aplica las reglas de M2-012.
3. El reloj inyectado da un único instante. Cuando avanza respecto a `desde`, se cierra el tramo, se abre el siguiente con tarifa y categoría copiadas y se persisten el motivo, el estado infeccioso y la versión. Si al insertar colisiona el índice de jaula abierta, se devuelve `JAULA_OCUPADA` y la transacción revierte también el cierre.
4. El formulario lee el detalle y pide las jaulas disponibles para la sede. Solicita el área `AISLAMIENTO` cuando la estancia es infecciosa o se marca la casilla. Envía la versión del detalle. Ante `VERSION_EN_CONFLICTO` o `JAULA_OCUPADA` conserva el motivo escrito, muestra el mensaje y vuelve a consultar los datos. Al completar el traslado, el tablero se actualiza.

**Decisión de implementación (por confirmar).** Una estancia activa sin tramo abierto devuelve 409 `VERSION_EN_CONFLICTO` antes de escribir. El resto de decisiones está en las Notes del plan. Se reutiliza la columna `motivo_traslado` y el contrato de M1 define el tamaño y los errores requeridos.

## Correcciones de la vuelta 1

- La lectura previa devuelve el 404, el alta o el conflicto de versión sin llamar a M1. Las pruebas unitarias cubren alta y versión con M1 indisponible, y la prueba e2e comprueba el 409 de una estancia cerrada.
- La validación de `infeccioso: false` se ejecuta al leer el tramo abierto, antes de comprobar la jaula destino. La prueba e2e usa una jaula ocupada y verifica el detalle del 400 y que se omite la consulta de ocupación.
- PostgreSQL verifica el 404 para una estancia de otra sede y comprueba que la estancia y su historial quedan intactos. La prueba invoca también el bloqueo en la sede incorrecta, porque el caso de uso ya termina en la lectura previa. Se cubre además el 409 de una estancia cerrada.
- Las pruebas del formulario localizan «Jaula destino» y «Motivo» con expresiones regulares para admitir el asterisco. El selector usa el filtro de área del ingreso y deja la validación del tamaño al servidor.
- **Decisión de implementación (por confirmar).** Se conserva el envío explícito de `infeccioso: false` cuando la estancia es no infecciosa y se deja la casilla sin marcar. Se agregó una prueba de Vitest para ese POST. La ejecución de Vitest queda a cargo del orquestador.

## Cómo probar

En el módulo, ejecutar los comandos de cierre del [informe](../../../../_orquestacion/INFORME.md). Con las ocho migraciones existentes aplicadas en una base de prueba, definir `TEST_DATABASE_URL` y ejecutar:

```powershell
npm test -- --runInBand test/integration/hospitalizacion/trasladar-de-jaula.repository.spec.ts
npm run test:e2e -- --runInBand trasladar-de-jaula.e2e-spec.ts
```

La integración verifica los UUID compartidos entre clínicas, la continuidad de los tramos y las carreras que esperan un bloqueo observado con `pg_blocking_pids`. Para provocar la violación real del índice en la carrera con el ingreso, la prueba entrega una lectura obsoleta de ocupación al traslado y verifica que se revierte el cierre. La unitaria reproduce el mensaje de PostgreSQL 16 que ya quedó registrado en `test/unit/hospitalizacion/registrar-ingreso-a-hospitalizacion.service.spec.ts`.

En `frontend/`, el orquestador ejecuta `npm run build` y `npm test -- src/pages/hospitalizacion/components/TrasladarDeJaula.test.tsx` fuera del sandbox.

## Rupturas controladas

| Regla alterada | Archivo desde el módulo | Prueba y fallo observado | SHA-256 original y restaurado |
|---|---|---|---|
| Omitir el cierre del tramo anterior | `src/application/services/hospitalizacion/trasladar-de-jaula.service.ts` | «Traslado» dejó `hasta` en nulo. SC-001 e2e recibió 409 en el segundo traslado. SC-001 con PostgreSQL recibió `MISMA_JAULA` al volver al origen. | `3323851B61E22F331C7F4822F2CD36B95A59DCE25736DDED9EA2D30E58610362` |
| Omitir la exigencia de aislamiento al marcar infeccioso | `src/application/services/hospitalizacion/trasladar-de-jaula.service.ts` | «Pasa a infeccioso» recibió 201 en la jaula general y esperaba 409. | `3323851B61E22F331C7F4822F2CD36B95A59DCE25736DDED9EA2D30E58610362` |
| Omitir la comprobación de misma jaula | `src/application/services/hospitalizacion/trasladar-de-jaula.service.ts` | «Misma jaula» recibió `JAULA_OCUPADA` y esperaba `MISMA_JAULA`. | `3323851B61E22F331C7F4822F2CD36B95A59DCE25736DDED9EA2D30E58610362` |
| Quitar `FOR UPDATE` de la hospitalización | `src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-traslado.repository.ts` | «Dos traslados simultáneos de la misma estancia» dejó de observar la espera en `pg_blocking_pids`. | `3F64B37C324E8BA735E4820456644A8F582F53524DBFDF75E0DBDDFD8EBBC620` |
| Quitar `sede_id` del SQL de `bloquear` | `src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-traslado.repository.ts` | «Estancia de otra sede» recibió del bloqueo la fila `ACTIVA` de versión 1 y esperaba `null`. Pasó tras la restauración. | `EBAEC1CC2B9250AD73826988667EC418C548D5B429F0CC23DBDE537AE51B0830` |

Jest salió con código 1 en cada ruptura. Los SHA-256 coinciden antes del cambio y después de restaurar los bytes.

## Diffs de archivos compartidos

```diff
--- a/src/domain/model/hospitalizacion/tramo.ts
+++ b/src/domain/model/hospitalizacion/tramo.ts
@@ -1,2 +1,3 @@
 // Feature M2-012
+// Feature M2-014
 import type { AreaJaula, CategoriaImpuesto, Jaula } from './jaula';
@@ -14,2 +15,3 @@
   readonly hasta: Date | null;
+  readonly motivoTraslado?: string | null;
 }
--- a/src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-tramo-hospitalizacion.repository.ts
+++ b/src/infrastructure/adapters/out/persistence/hospitalizacion/prisma-tramo-hospitalizacion.repository.ts
@@ -1,2 +1,3 @@
 // Feature M2-012
+// Feature M2-014
 import { randomUUID } from 'node:crypto';
@@ -17,3 +18,3 @@
           clinica_id, id, hospitalizacion_id, jaula_id, jaula_codigo, area,
-          tarifa_noche, categoria_impuesto, desde, hasta
+          tarifa_noche, categoria_impuesto, desde, hasta, motivo_traslado
         ) VALUES (
@@ -22,3 +23,3 @@
           ${tramo.tarifaNoche}::numeric, ${tramo.categoriaImpuesto},
-          ${tramo.desde}::timestamptz, ${tramo.hasta}::timestamptz
+          ${tramo.desde}::timestamptz, ${tramo.hasta}::timestamptz, ${tramo.motivoTraslado ?? null}
         )
--- a/src/infrastructure/config/hospitalizacion.module.ts
+++ b/src/infrastructure/config/hospitalizacion.module.ts
@@ -3,2 +3,11 @@
 // Feature M2-013
+// Feature M2-014
+import { TrasladarDeJaulaService } from '../../application/services/hospitalizacion/trasladar-de-jaula.service';
+import { TRASLADAR_DE_JAULA } from '../../domain/ports/in/hospitalizacion/trasladar-de-jaula.use-case';
+import {
+  TRASLADO_REPOSITORY,
+  type TrasladoRepositoryPort,
+} from '../../domain/ports/out/hospitalizacion/traslado.repository.port';
+import { TrasladarDeJaulaController } from '../adapters/in/http/hospitalizacion/trasladar-de-jaula.controller';
+import { PrismaTrasladoRepository } from '../adapters/out/persistence/hospitalizacion/prisma-traslado.repository';
 import { Module } from '@nestjs/common';
@@ -60,4 +69,39 @@
     ConsultarTableroDeHospitalizacionController,
+    TrasladarDeJaulaController,
   ],
   providers: [
+    { provide: TRASLADO_REPOSITORY, useClass: PrismaTrasladoRepository },
+    {
+      provide: TRASLADAR_DE_JAULA,
+      useFactory: (
+        contexto: ContextoPeticionPort,
+        pacientes: PacientesPort,
+        jaulas: JaulaRepositoryPort,
+        traslados: TrasladoRepositoryPort,
+        tramos: TramoHospitalizacionRepositoryPort,
+        ocupacion: OcupacionJaulasPort,
+        transaccion: TransaccionPort,
+        ahora: () => Date,
+      ) =>
+        new TrasladarDeJaulaService(
+          contexto,
+          pacientes,
+          jaulas,
+          traslados,
+          tramos,
+          ocupacion,
+          transaccion,
+          ahora,
+        ),
+      inject: [
+        CONTEXTO_PETICION_PORT,
+        PACIENTES_PORT,
+        JAULA_REPOSITORY,
+        TRASLADO_REPOSITORY,
+        TRAMO_HOSPITALIZACION_REPOSITORY,
+        OCUPACION_JAULAS_PORT,
+        TRANSACCION_PORT,
+        RELOJ_HORARIOS,
+      ],
+    },
     {
--- a/frontend/src/api/hospitalizacion.ts
+++ b/frontend/src/api/hospitalizacion.ts
@@ -2,5 +2,6 @@
 // Feature M2-013
+// Feature M2-014
 import type { MascotaEncontrada } from './citas';
 import { peticion } from './http';
-import type { AreaJaula, DatosJaula } from './jaulas';
+import type { AreaJaula, DatosJaula, TamanoJaula } from './jaulas';
 
@@ -8,2 +9,3 @@
   mascota: Omit<MascotaEncontrada, 'tutor'> & {
+    tamano: TamanoJaula | 'NO_APLICA';
     alertas: { tipo: 'ALERGIA' | 'CONDICION_CRONICA' | 'COMPORTAMIENTO'; texto: string }[];
@@ -43,2 +45,13 @@
   }>('/api/hospitalizaciones', { method: 'POST', sedeId, body });
+}
+
+export function registrarTraslado(
+  sedeId: string,
+  hospitalizacionId: string,
+  body: { jaulaId: string; motivo: string; infeccioso: boolean; version: number },
+) {
+  return peticion<{ tramoId: string; desde: string; version: number }>(
+    '/api/hospitalizaciones/' + encodeURIComponent(hospitalizacionId) + '/traslados',
+    { method: 'POST', sedeId, body },
+  );
 }
--- a/frontend/src/pages/hospitalizacion/ConsultarTableroDeHospitalizacionPage.tsx
+++ b/frontend/src/pages/hospitalizacion/ConsultarTableroDeHospitalizacionPage.tsx
@@ -1,2 +1,3 @@
 // Feature M2-013
+// Feature M2-014
 import { Fragment, useEffect, useState } from 'react';
@@ -21,2 +22,3 @@
 import estilosTablero from './TableroHospitalizacion.module.css';
+import { TrasladarDeJaula } from './components/TrasladarDeJaula';
 
@@ -62,2 +64,7 @@
   const [seleccion, setSeleccion] = useState<{ id: string; nombre: string }>();
+  const [traslado, setTraslado] = useState<NonNullable<JaulaDelTablero['ocupante']>>();
+
+  function recargarTablero() {
+    setRecarga((actual) => actual + 1);
+  }
 
@@ -114,2 +121,3 @@
                 }
+                onTrasladar={setTraslado}
               />
@@ -119,2 +127,12 @@
       ))}
+      {traslado && esVeterinario ? (
+        <TrasladarDeJaula
+          key={traslado.hospitalizacionId}
+          sede={sede}
+          hospitalizacionId={traslado.hospitalizacionId}
+          mascota={traslado.mascota}
+          onCerrar={() => setTraslado(undefined)}
+          onRecargar={recargarTablero}
+        />
+      ) : null}
       {seleccion ? (
@@ -136,2 +154,3 @@
   onDetalle,
+  onTrasladar,
 }: {
@@ -141,2 +160,3 @@
   onDetalle(ocupante: NonNullable<JaulaDelTablero['ocupante']>): void;
+  onTrasladar(ocupante: NonNullable<JaulaDelTablero['ocupante']>): void;
 }) {
@@ -193,2 +213,7 @@
             </Button>
+            {esVeterinario ? (
+              <Button variant="secondary" onClick={() => onTrasladar(ocupante)}>
+                Trasladar
+              </Button>
+            ) : null}
             {esVeterinario ? (
```
