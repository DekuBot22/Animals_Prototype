# Implementación: Agregar adenda (M1-014)

**Spec**: [agregar_adenda.md](../1-functional/agregar_adenda.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Caso de prueba**: [TC-014-agregar-adenda.md](../4-testing/TC-014-agregar-adenda.md)

> Para encontrar todos los archivos: buscar `Feature M1-014`. Los archivos compartidos que tocó llevan `// Feature M1-014` debajo de su marca original.

Extiende la historia clínica (M1-013): un veterinario agrega una aclaración o corrección a una atención ya **finalizada**; la adenda queda con su autor y la hora de la base de datos y se ve debajo de la atención en la historia. La atención original no cambia nunca, la adenda no se edita ni se borra, y no se publica ningún aviso. Vive en el contexto `clinica`.

## 1. Recorrido de una adenda

`POST /api/atenciones/{atencionId}/adendas` con `{ texto }`, token de VETERINARIO (cualquiera de la clínica, sin sede activa):

```text
HTTP ─► guards (JWT, @Roles('VETERINARIO'))
     ─► AgregarAdendaController            solo traduce HTTP (id no UUID = ATENCION_NO_ENCONTRADA)
     ─► AgregarAdendaService.agregar
          1. clinicaId del token (sin clínica = PROHIBIDO)
          2. AtencionRepositoryPort.buscar(clinicaId, id)   ATENCION_NO_ENCONTRADA si no existe
          3. estado distinto de FINALIZADA                  ADENDA_SOLO_FINALIZADA (409)
          4. validarTextoDeAdenda: 10 a 2000 caracteres      DATOS_INVALIDOS (campo texto)
          5. AdendaRepositoryPort.crear({id, clinicaId, atencionId, texto, autorId, autorNombre})
               └─ INSERT: la hora (creada_en) la pone la base con now() y vuelve en la fila
◄─── 201 { adendaId, creadaEn }   (creadaEn con el offset de la zona de la clínica)
```

El servicio solo **lee** la atención (una prueba de arquitectura lo exige): no hay transacción, bloqueo ni escritura sobre ella, porque una atención finalizada ya no vuelve a cambiar. No usa outbox ni eventos (FR-004).

### Cómo la ve la historia (cambio a M1-013)

`GET /api/mascotas/{id}/historia`: después de cortar la página, `ConsultarHistoriaClinicaService` pide en **una sola lectura** (`AdendaRepositoryPort.listarPorAtenciones`) las adendas de las atenciones de esa página y las pone en el campo `adendas` de cada registro de tipo `ATENCION` (lista vacía si no tiene), de la más antigua a la más reciente. Los registros de otros tipos no llevan el campo. Las adendas no son registros aparte: no cambian el `total`, y el filtro `tipo` sigue siendo el de M1-013 (con `tipo=VACUNA` no salen; con `tipo=ATENCION` sí).

## 2. Archivos por capa

| Capa | Archivos |
| ------ | ------ |
| Dominio | `domain/model/clinica/adenda.ts` (`Adenda` solo de lectura, `NuevaAdenda`, `validarTextoDeAdenda`); `domain/errors/adenda-solo-finalizada.error.ts` (409). Reutiliza `ATENCION_NO_ENCONTRADA` (M1-009) y `DATOS_INVALIDOS` |
| Puertos | `ports/in/clinica/agregar-adenda.use-case.ts`; `ports/out/clinica/adenda.repository.port.ts` (solo `crear` y `listarPorAtenciones`: ni cambiar ni borrar) |
| Aplicación | `application/services/clinica/agregar-adenda.service.ts` |
| HTTP | `adapters/in/http/clinica/agregar-adenda.controller.ts` (1 endpoint, OpenAPI) y `agregar-adenda.dto.ts` |
| Datos | `adapters/out/persistence/clinica/prisma-adenda.repository.ts` (Prisma Client tipado, siempre `clinicaId`; solo `create` y `findMany`); `prisma/schema.prisma` (modelo `Adenda`, relación `adendas` en `Atencion`); migración `20261201001400_agregar_adenda` |
| Módulo | `config/clinica.module.ts` (acceso a datos, caso de uso, controlador; la historia recibe el acceso a datos de adendas) |
| Historia (M1-013, tocado) | `consultar-historia-clinica.service.ts`, `consultar-historia-clinica.use-case.ts`, `consultar-historia-clinica.dto.ts` (campo `adendas`), `consultar-historia-clinica.controller.ts` (solo la descripción de OpenAPI) |
| Frontend | `frontend/src/api/historia.ts` (`agregarAdenda`, tipo `AdendaApi`); `pages/clinica/AgregarAdenda.tsx` (botón y formulario); `ConsultarHistoriaClinicaPage.tsx` (lista de adendas bajo la atención y botón solo para el veterinario) y su `.module.css` |
| Pruebas | `test/unit/clinica/agregar-adenda.service.spec.ts`, `test/e2e/agregar-adenda.e2e-spec.ts`, `test/integration/clinica/agregar-adenda.repository.spec.ts` (omitida sin PostgreSQL), bloque «M1-014» de `test/architecture/marca-y-aislamiento.spec.ts`, bloque de adendas en `ConsultarHistoriaClinicaPage.test.tsx`. Apoyo: `test/support/adendas-memoria.ts` y su cableado en `app-atencion.ts` |

Archivos de la base (`// Feature BASE`) modificados: ninguno. Archivos de M1-013 modificados: los de la fila «Historia (M1-013, tocado)», `ConsultarHistoriaClinicaPage.tsx`/`.test.tsx`, `consultar-historia-clinica.service.spec.ts` y `consultar-historia-clinica.e2e-spec.ts` (ver `implementacion.md` de M1-013, sección 3).

## 3. Decisiones

- **Autor y hora**: el autor sale del token (`sub` y `nombre`), nunca del cuerpo (un campo de más se rechaza). La hora es `now()` de PostgreSQL (`DEFAULT now()` en la migración y `dbgenerated("now()")` en Prisma, de modo que el cliente no la envía) y vuelve en la adenda creada; el reloj de la aplicación no interviene. Las pruebas usan el reloj fijo como «hora de la base».
- **Inmutable en tres capas**: el dominio no tiene métodos que cambien la adenda; el puerto y el acceso a datos no tienen cambiar ni borrar (prueba de arquitectura); el controlador solo tiene `POST`. Además la migración crea un disparador `adenda_inmutable` que rechaza `UPDATE` y `DELETE` aunque alguien entre por SQL, y la llave foránea con `atencion` es `RESTRICT`.
- **Una atención finalizada no se bloquea**: no vuelve a borrador ni se descarta, por eso no hace falta `SELECT … FOR UPDATE` ni transacción.
- **Cualquier veterinario de la clínica** puede agregar (caso límite): no se compara con el autor de la atención. La recepción y el administrador reciben `PROHIBIDO`.
- **Cargos e insumos** (caso límite): la adenda no toca `atencion_servicio`, `atencion_insumo` ni publica nada; lo prueba un e2e que compara las líneas y el outbox antes y después.

## 4. Decisiones de implementación (por confirmar)

1. **Dónde se muestra**: las adendas van dentro del registro de la atención (`adendas[]`), no como registros `ADENDA` de la línea de tiempo. Así quedan «debajo de la atención» como pide la spec de M1-014, no alteran el total ni la paginación de M1-013 y el filtro por tipo no cambia. FR-001 de M1-013 dice «paginadas y de más reciente a más antigua»: las atenciones lo están; las adendas de cada atención salen de la más antigua a la más reciente (como una conversación).
2. **Orden de los errores**: la atención no existe → es un borrador → el texto no vale (el de M1-009: existe → estado → datos). Un borrador con texto corto responde `ADENDA_SOLO_FINALIZADA`.
3. **Texto**: se cuentan caracteres (no unidades UTF-16) sin los espacios de los extremos, y se guarda recortado; el `CHECK` de la base usa `btrim`. La spec no dice si los espacios cuentan.
4. **Dependencia nueva de la historia**: `ConsultarHistoriaClinicaService` recibe un tercer parámetro, el acceso a datos de adendas (solo lectura), en lugar de ampliar el puerto de solo lectura de la historia; así `HistoriaClinicaRepositoryPort` sigue sin dependencia de M1-014.
5. **Pantalla**: no hay pantalla nueva ni ruta ni menú: el componente vive en la pantalla de la historia (T015). El archivo está en `pages/clinica/`, junto a los de las otras features, y no en `pages/clinica/components/` como decía el plan. La pantalla no revisa el largo antes de enviar: muestra el aviso de la API junto al campo.
6. **`DEFAULT now()`**: es la hora de inicio de la transacción de PostgreSQL; con un único `INSERT` coincide con la de la sentencia.

## 5. Reglas críticas probadas rompiéndolas

| Regla | Rotura | Pruebas que fallaron | Restaurado |
| ------ | ------ | ------ | ------ |
| Solo atenciones finalizadas (escenario «Borrador», FR-001) | se quitó la línea `estado !== 'FINALIZADA'` del servicio | unit «Borrador…» y «orden de los errores…»; e2e «Borrador…» | Sí |
| Texto de 10 a 2000 (escenario «Texto corto», FR-001) | el mínimo pasó de 10 a 5 | 5 unitarias (5, 9 caracteres, espacios, emoji, servicio) y 2 e2e («Texto corto» y «Texto: 10 y 2000…») | Sí |
| La historia muestra las adendas (SC-001) | el servicio de la historia dejó de leer las adendas | unit «SC-001…» y 4 e2e de adendas | Sí |

## 6. Qué no se pudo verificar en la implementación inicial

PostgreSQL no existe en esta sesión: la migración **no se aplicó**; no se comprobó el `CHECK` de 10 a 2000, `DEFAULT now()`, el disparador que rechaza `UPDATE` y `DELETE` ni la llave `RESTRICT`. La prueba de integración (`test/integration/clinica/agregar-adenda.repository.spec.ts`: índice, `CHECK`, hora por defecto, llave, disparador y que no devuelve nada de una clínica sin datos) se omite sin `TEST_DATABASE_URL` y no se ejecutó; tampoco se sembraron dos clínicas para probar el aislamiento real ni un `UPDATE`/`DELETE` real contra el disparador. El frontend se probó con `fetch` simulado, no en un navegador. Por eso T002, T007, T013 y T019 del plan quedan `[ ]`.

## 7. Cierre 2 (17-dic-2026): pruebas nuevas

El bloque de aislamiento pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas).

No se cambió código de `src/`. En `test/integration/clinica/agregar-adenda.repository.spec.ts` se agregó el bloque «aislamiento entre clínicas de la adenda» (4 casos): `crear` pone la hora de la base y `listarPorAtenciones` solo devuelve las adendas de la clínica (también con las dos atenciones a la vez); una adenda de la clínica B que cuelga de una atención de A no aparece en la lista de A; el orden de creación; y un UPDATE y un DELETE reales fallan con el disparador («Una adenda no se edita ni se borra») y la atención con adendas no se borra. Cierra T007 y T013.

### Ruptura comprobada

| Regla | Rotura | Resultado | Restaurado |
| ------ | ------ | ------ | ------ |
| Una adenda solo la ve su clínica | se quitó `clinicaId` del `where` de `listarPorAtenciones` en `prisma-adenda.repository.ts` | fallaron 2 de las 4 pruebas nuevas (las otras 2, orden y disparador, no dependen de ese filtro) | Sí, SHA-256 igual antes y después |
