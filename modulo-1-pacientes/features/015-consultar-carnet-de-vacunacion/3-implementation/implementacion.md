# Implementación: Consultar carnet de vacunación (M1-015)

**Spec**: [consultar_carnet_de_vacunacion.md](../1-functional/consultar_carnet_de_vacunacion.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Caso de prueba**: [TC-015-consultar-carnet-de-vacunacion.md](../4-testing/TC-015-consultar-carnet-de-vacunacion.md)
**Rama**: `feature/M1-015-consultar-carnet-de-vacunacion` (la crea el usuario)

> Para encontrar todos los archivos: buscar `Feature M1-015`. Los archivos compartidos que tocó llevan `// Feature M1-015` debajo de su marca original.

Vista de solo lectura de las vacunas aplicadas de una mascota y de las dosis que le faltan según el esquema de su especie (con fecha sugerida y estado), que se imprime para el tutor. La ven recepción, veterinario y administrador de la clínica. No crea tablas, no publica avisos, no escribe nada. Última feature de M1. Vive en el contexto `clinica`.

## 1. Recorrido de una consulta

`GET /api/mascotas/{mascotaId}/carnet`, token de RECEPCIONISTA, VETERINARIO o ADMIN_CLINICA (sin sede activa):

```text
HTTP ─► guards (JWT, @Roles('RECEPCIONISTA','VETERINARIO','ADMIN_CLINICA'))
     ─► ConsultarCarnetDeVacunacionController     solo traduce HTTP (id no UUID = MASCOTA_NO_ENCONTRADA)
     ─► ConsultarCarnetDeVacunacionService.consultar
          1. clinicaId y zona horaria del token
          2. la mascota debe existir en la clínica (MASCOTA_NO_ENCONTRADA); una fallecida sí se consulta
          3. en paralelo: tutor, especie, raza, cabecera del esquema de la especie y vacunas aplicadas de la mascota
          4. dosis activas del esquema (si hay esquema)
          5. «hoy» = fechaLocal(RELOJ_PORT.ahora(), zona); Carnet.componer calcula las pendientes
◄─── 200 { mascota, tutor, aplicadas[], pendientes[], alDia }
```

Respuesta: `aplicadas[{ aplicacionId, fecha (con offset de la clínica), vacuna, dosisCodigo, dosisNombre, codigoLote, veterinario, proximaDosisFecha }]` de la más antigua a la más reciente; `pendientes[{ dosisCodigo, dosisNombre, fechaSugerida (AAAA-MM-DD o nula), estado }]`; `alDia` (booleano, FR-002). Mascota: nombre, número de historia, especie, raza, sexo, nacimiento y estado; tutor: nombre y teléfono. Nada clínico más (BR-001).

## 2. Archivos por capa

| Capa | Archivos |
| ------ | ------ |
| Dominio | `domain/model/clinica/carnet.ts`: `Carnet.componer`, `calcularPendientes`, `estadoDeDosis`, `DIAS_DE_DOSIS_PROXIMA = 30`; reutiliza `MASCOTA_NO_ENCONTRADA` (M1-004), sin errores nuevos |
| Puertos | `ports/in/clinica/consultar-carnet-de-vacunacion.use-case.ts`; de salida solo se reutilizan los de mascota, tutor, especie, raza, esquema, dosis y reloj; **se agrega** `listarPorMascota` a `VacunaAplicadaRepositoryPort` (M1-010, cambio aditivo) |
| Aplicación | `application/services/clinica/consultar-carnet-de-vacunacion.service.ts` |
| HTTP | `adapters/in/http/clinica/consultar-carnet-de-vacunacion.controller.ts` (1 endpoint, OpenAPI) y `.dto.ts` |
| Datos | `listarPorMascota` en `prisma-vacuna-aplicada.repository.ts` (`where: { clinicaId, mascotaId }`, orden `aplicadaEn`, `id`; usa el índice `idx_vacuna_aplicada_historia` de M1-013). **Sin migración nueva** |
| Módulo | `config/clinica.module.ts` (caso de uso y controlador) |
| Frontend | `frontend/src/api/carnet.ts`; `pages/clinica/ConsultarCarnetDeVacunacionPage.tsx`, `.module.css` y `.test.tsx`; ruta `/mascotas/:mascotaId/carnet` en `App.tsx` (guardia propia, sin ítem de menú porque lleva el id); `puedeVerCarnetDeVacunacion` en `lib/roles.ts`; enlace «Carnet» en cada fila de `GestionarMascotasPage.tsx` (punto de entrada de la recepción) |
| Pruebas | `test/unit/clinica/consultar-carnet-de-vacunacion.service.spec.ts`, `test/e2e/consultar-carnet-de-vacunacion.e2e-spec.ts`, `test/integration/clinica/consultar-carnet-de-vacunacion.repository.spec.ts` (omitida sin PostgreSQL), bloque «M1-015» de `test/architecture/marca-y-aislamiento.spec.ts`; apoyo: `listarPorMascota` en `test/support/vacunas-memoria.ts` |

Archivos de la base (`// Feature BASE`) modificados: ninguno. Archivos de features anteriores tocados (cambios aditivos): `vacuna-aplicada.repository.port.ts`, `prisma-vacuna-aplicada.repository.ts`, `vacunas-memoria.ts` (M1-010), `clinica.module.ts`, `App.tsx`, `lib/roles.ts`, `GestionarMascotasPage.tsx` (enlace «Carnet»), `marca-y-aislamiento.spec.ts` (excluye `carnet` de la regla de M1-008, cuya expresión `/clinica/` coincide con sus archivos). Las pruebas de las features anteriores pasan sin cambios.

## 3. Decisión de diseño (por confirmar con el equipo): cálculo del carnet

- **Pendiente** = dosis activa del esquema de la especie cuyo `dosisCodigo` no tiene ninguna vacuna aplicada de la mascota. Se recorren por `orden`. Si una dosis se aplicó más de una vez, cuenta la última. Una vacuna aplicada con una dosis que ya no está en el esquema se muestra en «aplicadas» y no genera pendiente.
- **Fecha sugerida** (FR-004): la primera dosis del esquema = `fecha_nacimiento + edad_minima_semanas × 7 días`. Cada dosis siguiente = fecha en que se aplicó la dosis anterior del esquema (día local de la clínica) + el `intervalo_dias` de esa dosis anterior; si la anterior sigue pendiente, se parte de su propia fecha sugerida (así se encadenan varias pendientes).
- **Estado** (FR-002), con el día local de la clínica: `VENCIDA` si `fechaSugerida < hoy`; `PROXIMA` si está entre hoy y hoy + 30 días (ambos incluidos); `AL_DIA` si es posterior. El carnet está al día (`alDia`) cuando ninguna pendiente es `PROXIMA` o `VENCIDA`; sin pendientes también está al día.
- **Sin fecha de nacimiento**: la primera dosis queda pendiente con `fechaSugerida` nula y `PROXIMA`; el carnet no queda al día.
- **«Hoy»** es `fechaLocal(RELOJ_PORT.ahora(), zonaHoraria del token)`, nunca la fecha del servidor (lección 4); una prueba de arquitectura prohíbe `new Date()` y `Date.now()` en el dominio y el servicio del carnet.

## 4. Decisiones de implementación (por confirmar)

1. **Dosis anterior sin intervalo**: si la dosis anterior del esquema tiene `intervaloDias` nulo (última del esquema, pero hay otra después), la siguiente se calcula desde el nacimiento (nacimiento + edad mínima), como la primera. La spec no lo dice.
2. **Cadena sin nacimiento**: sin fecha de nacimiento y sin la primera aplicada, las siguientes dosis también salen sin fecha y `PROXIMA` (la spec solo fija la primera). Con la primera aplicada, la siguiente sí tiene fecha (aplicación + intervalo).
3. **Campo extra `alDia`** en la respuesta (la spec define el estado «al día» del carnet; el plan no lo lista como campo). Más `aplicacionId` en cada vacuna aplicada, para la clave de la fila.
4. **Mascota fallecida**: se consulta igual y sus dosis pendientes se calculan igual (no se agregó una regla que las oculte).
5. **Sin esquema o con un esquema sin dosis activas**: solo se muestra lo aplicado.
6. **Datos de la clínica para imprimir**: los pone la pantalla con `GET /api/clinica` de M0 (nombre comercial, razón social y NIT); si M0 no responde, el membrete dice «Clínica veterinaria» y el carnet se muestra igual. La vista de impresión es `window.print()` con CSS `@media print` que oculta el menú lateral y los botones (usa `:global(aside)`, así que mientras esa hoja de estilos esté cargada también oculta el menú al imprimir otras pantallas).
7. **Enlace de entrada**: «Carnet» en cada fila de la pantalla de mascotas (activas y fallecidas); el plan no dice desde dónde se llega.
8. **Lectura sin límite**: `listarPorMascota` trae todas las vacunas de la mascota (pocas por animal); no hay paginación.
9. «Recarga ante `VERSION_EN_CONFLICTO`» de la tarea T014 no aplica: la pantalla no escribe ni maneja versiones; los errores de carga se resuelven con «Reintentar» (igual que M1-013).
10. `test/integration/...` se nombra `.spec.ts` como pide Jest (lección 2).

## 5. Reglas críticas probadas rompiéndolas

| Regla | Rotura | Pruebas que fallaron | Restaurado |
| ------ | ------ | ------ | ------ |
| `VENCIDA` solo si la fecha sugerida es anterior a hoy (FR-002) | `fechaSugerida <= hoy` en `estadoDeDosis` | 2 unitarias (límites del estado y fecha local) y 1 e2e («El estado de cada dosis se calcula con la fecha local…») | Sí |
| El estado usa el día local de la clínica (caso límite) | `hoy` salía de `toISOString()` (UTC) en el servicio | 1 unitaria y 1 e2e de fecha local | Sí |
| Sin fecha de nacimiento la primera dosis es `PROXIMA` (caso límite) | `estadoDeDosis(null, …)` devolvía `AL_DIA` | 2 unitarias y 1 e2e | Sí |

## 6. Qué no se pudo verificar en la implementación inicial

PostgreSQL no existe en esta sesión: no hay migración nueva (la lectura usa el índice de M1-013, también sin aplicar), la prueba de integración (`test/integration/clinica/consultar-carnet-de-vacunacion.repository.spec.ts`: el índice y que `listarPorMascota` no devuelve nada de una clínica o mascota sin datos) se omite sin `TEST_DATABASE_URL` y no se ejecutó, y el p95 < 300 ms (NFR-001) solo se midió con el acceso a datos en memoria. La siembra de dos clínicas con vacunas contra la base real queda pendiente. La impresión se probó con `window.print` simulado: el aspecto de la hoja impresa no se revisó en un navegador.

## 7. Cierre 2 (17-dic-2026): pruebas nuevas

El bloque de aislamiento y rendimiento pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas). El p95 del carnet fue de 12,6 ms (límite 300 ms).

No se cambió código de `src/`. En `test/integration/clinica/consultar-carnet-de-vacunacion.repository.spec.ts`:

- **Aislamiento (T006), 2 casos.** `listarPorMascota` con vacunas de dos clínicas, también con vacunas de la clínica B que apuntan a la mascota de A: cada clínica ve solo las suyas y en orden de aplicación; la próxima dosis y la hora de aplicación vuelven tal como se escribieron.
- **Rendimiento (T019), 1 caso.** Mascota con 40 vacunas aplicadas, esquema de 5 dosis y otras 40 vacunas de otra clínica; `ConsultarCarnetDeVacunacionService` con el acceso a datos real; 1 consulta de calentamiento y 30 medidas; p95 < 300 ms (con `timeout` de 120 s). El cálculo usa `test/support/p95.ts`.

### Ruptura comprobada

| Regla | Rotura | Resultado | Restaurado |
| ------ | ------ | ------ | ------ |
| El carnet solo lee las vacunas de su clínica | se quitó `clinicaId` del `where` de `listarPorMascota` en `prisma-vacuna-aplicada.repository.ts` | falló la prueba de aislamiento (la de próxima dosis no depende de ese filtro) | Sí, SHA-256 igual antes y después |
