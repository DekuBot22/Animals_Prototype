# Implementación: Consultar historia clínica (M1-013)

**Spec**: [consultar_historia_clinica.md](../1-functional/consultar_historia_clinica.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Caso de prueba**: [TC-013-consultar-historia-clinica.md](../4-testing/TC-013-consultar-historia-clinica.md)

> Para encontrar todos los archivos: buscar `Feature M1-013`. Los archivos compartidos que tocó llevan `// Feature M1-013` debajo de su marca original. **Actualizado con M1-014 (adendas)**: lo que cambió está marcado «M1-014» y los archivos tocados llevan también `// Feature M1-014`.

Vista de solo lectura de todo lo clínico de una mascota: atenciones finalizadas, vacunas aplicadas, recetas emitidas y consentimientos firmados en una sola línea de tiempo, de más reciente a más antigua, con filtros por tipo y rango de fechas, paginación y la curva de peso; **cada atención trae sus adendas (M1-014)**. La ven el veterinario y el administrador de la clínica; la recepción usa el carnet (M1-015). No crea tablas, no publica avisos, no escribe nada. Vive en el contexto `clinica`.

## 1. Recorrido de una consulta

`GET /api/mascotas/{mascotaId}/historia?tipo=&desde=&hasta=&pagina=&tamanoPagina=`, token de VETERINARIO o ADMIN_CLINICA (sin sede activa):

```text
HTTP ─► guards (JWT, @Roles('VETERINARIO','ADMIN_CLINICA'))
     ─► ConsultarHistoriaClinicaController      solo traduce HTTP (id no UUID = MASCOTA_NO_ENCONTRADA)
     ─► ConsultarHistoriaClinicaService.consultar
          1. clinicaId del token; validarFiltroDeHistoria (tipo, días AAAA-MM-DD de la clínica) y paginación
          2. la mascota debe existir en la clínica (MASCOTA_NO_ENCONTRADA); una fallecida sí se consulta
          3. a cada fuente pedida (solo las del filtro de tipo) se le piden sus primeros pagina*tamanoPagina
             registros ya ordenados, más su total; la curva de peso se lee siempre completa
          4. HistoriaClinica.componer une las fuentes, ordena (fecha desc, tipo, id desc) y corta la página
          5. (M1-014) una sola lectura de las adendas de las atenciones de la página (AdendaRepositoryPort.listarPorAtenciones)
◄─── 200 { items[{tipo, fecha, resumen, referenciaId, atencionId, veterinarioNombre, detalle, adendas? (solo ATENCION)}], pagina, tamanoPagina, total, curvaPeso[] }
```

Las fechas salen con el offset de la zona de la clínica. **M1-014**: `adendas` solo viene en los registros `ATENCION` (`[{ adendaId, texto, autorId, autorNombre, creadaEn }]`, vacío si no tiene, de la más antigua a la más reciente); no cuenta en `total` ni cambia con el filtro de fechas, y con `tipo` distinto de `ATENCION` no sale. `desde` incluye el primer instante de ese día y `hasta` el último (se traduce a `[desde, día siguiente de hasta)`).

## 2. Archivos por capa

| Capa | Archivos |
| ------ | ------ |
| Dominio | `domain/model/clinica/historia-clinica.ts` (`HistoriaClinica.componer`, `validarFiltroDeHistoria`, `registroDeAtencion/Vacuna/Receta/Consentimiento`, `puntoDePeso`, `compararRegistros`, `exigirPaginaRecorrible`); reutiliza `MASCOTA_NO_ENCONTRADA` (M1-004), sin errores nuevos |
| Puertos | `ports/in/clinica/consultar-historia-clinica.use-case.ts`; `ports/out/clinica/historia-clinica.repository.port.ts` (solo lecturas: `atenciones`, `vacunas`, `recetas`, `consentimientos`, `curvaDePeso`) |
| Aplicación | `application/services/clinica/consultar-historia-clinica.service.ts` (M1-014: recibe `AdendaRepositoryPort` como tercer parámetro y arma `adendas` de cada atención de la página) |
| HTTP | `adapters/in/http/clinica/consultar-historia-clinica.controller.ts` (1 endpoint, OpenAPI) y `.dto.ts` (M1-014: `AdendaDeHistoriaDto` y el campo opcional `adendas`) |
| Datos | `adapters/out/persistence/clinica/prisma-historia-clinica.repository.ts` (Prisma Client tipado, siempre `clinicaId` + mascota; reutiliza los mapeos de fila de M1-009, M1-010 y M1-011); migración `20261201001300_consultar_historia_clinica` (solo 3 índices, ninguna tabla) |
| Módulo | `config/clinica.module.ts` (acceso a datos, caso de uso, controlador) |
| Frontend | `frontend/src/api/historia.ts`; `pages/clinica/ConsultarHistoriaClinicaPage.tsx`, `.module.css` y `.test.tsx`; ruta `/mascotas/:mascotaId/historia` en `App.tsx` (guardia propia: VETERINARIO y ADMIN_CLINICA, sin ítem de menú porque lleva el id); `puedeVerHistoriaClinica` en `lib/roles.ts`; enlace «Ver historia clínica» en el editor de la atención (`RegistrarAtencionClinicaPage.tsx`); M1-014: las adendas bajo cada atención y el componente `AgregarAdenda.tsx` (botón solo para el veterinario) |
| Pruebas | `test/unit/clinica/consultar-historia-clinica.service.spec.ts`, `test/e2e/consultar-historia-clinica.e2e-spec.ts`, `test/integration/clinica/consultar-historia-clinica.repository.spec.ts` (omitida sin PostgreSQL), bloque «M1-013» de `test/architecture/marca-y-aislamiento.spec.ts`. Apoyo: `test/support/historia-clinica-memoria.ts` y su cableado en `app-atencion.ts`; M1-014 agrega pruebas de adendas en la unitaria, el e2e y la pantalla, y la prueba de la pantalla «solo lectura» pasó a «no se edita nada» (lo único que se agrega es una adenda) |

Archivos de la base (`// Feature BASE`) modificados: ninguno.

## 3. Decisiones

- **Una consulta por fuente con límite, sin unir en SQL.** Cada fuente (atenciones, vacunas, recetas, consentimientos) ordena por fecha e `id` descendentes y entrega solo sus primeros `pagina * tamanoPagina` registros; la unión en memoria nunca recorre más que eso por fuente (NFR-001). Tope: no se puede recorrer más allá de 100 000 registros (`DATOS_INVALIDOS` en `pagina`; hay que usar filtros).
- **Orden total y estable**: fecha descendente, luego tipo (atención, receta, vacuna, consentimiento), luego identificador descendente.
- **Solo lo definitivo** (FR-004, SC-002): atenciones `FINALIZADA`, recetas `EMITIDA`, consentimientos cuya atención está `FINALIZADA`. El dominio además rechaza convertir un borrador en registro.
- **La historia sigue al animal** (BR-001): todo se busca por `mascota_id`, nunca por tutor (una prueba de arquitectura lo exige).
- **Curva de peso** (FR-003): el peso del examen de cada atención finalizada que lo midió, de la más antigua a la más reciente; no depende de los filtros ni de la página.
- **El consentimiento no trae la imagen de la firma** (el acceso a datos la excluye con `select`).
- **Índices**: se agregan `idx_atencion_historia` (parcial `estado = 'FINALIZADA'`), `idx_vacuna_aplicada_historia` e `idx_receta_historia` (parcial `estado = 'EMITIDA'`), todos por `(clinica_id, mascota_id, fecha DESC, id DESC)`. Prisma no declara índices parciales ni descendentes con `WHERE`, por eso solo están en la migración. Los índices de las migraciones de M1-009 a M1-011 que decían «Historia (M1-013)» se dejan como están.
- **Adendas (M1-014)**: se leen por el acceso a datos de las adendas (no por `HistoriaClinicaRepositoryPort`, que sigue siendo solo de las cuatro fuentes), en una sola consulta por página (`WHERE clinica_id AND atencion_id IN (…)`, índice `idx_adenda_atencion`), de modo que la primera página no recorre más adendas que las de sus atenciones. Al mostrarse dentro de la atención, no son registros de la línea de tiempo: no cambian el orden, el total ni la paginación.
- **Pantalla**: el encabezado (nombre, número de historia, fallecida) sale de `GET /api/pacientes/{id}` (S-M1-01); si falla, la historia se muestra igual. Las hojas de receta y consentimiento se enlazan solo para el veterinario (sus rutas son de «Atención clínica»). «Recarga ante `VERSION_EN_CONFLICTO`» del plan no aplica: la pantalla no escribe y no maneja versiones; cualquier error de carga se resuelve con «Reintentar».

## 4. Decisiones de implementación (por confirmar)

1. **Adendas** (FR-001 y resumen de la spec) — resuelto con M1-014: van **dentro de la atención** (`adendas[]`) y no como una fuente `ADENDA`; el filtro por tipo sigue siendo `ATENCION | VACUNA | RECETA | CONSENTIMIENTO` y las adendas viajan con su atención (con `tipo=ATENCION` salen; con otro tipo no). FR-001 dice «paginadas y de más reciente a más antigua»: las atenciones lo están; las adendas de cada atención salen de la más antigua a la más reciente. Por confirmar.
2. Máximo de 100 registros por página y de 100 000 recorribles (el plan no fija tamaños).
3. Enlace «Ver historia clínica» dentro del editor de la atención como punto de entrada (el plan no dice desde dónde se llega a la pantalla).

## 5. Reglas críticas probadas rompiéndolas

| Regla | Rotura | Prueba que falló | Restaurado |
| ------ | ------ | ------ | ------ |
| La recepción no abre la historia (escenario «Recepción») | se agregó `RECEPCIONISTA` a `@Roles` del controlador | e2e «Recepción: la recepcionista que intenta abrir la historia se rechaza…» y la prueba de arquitectura del endpoint | Sí |
| Solo atenciones finalizadas llegan de la base (SC-002) | se quitó `estado: 'FINALIZADA'` del `where` de `atenciones` en el acceso a datos Prisma | prueba de arquitectura «el acceso a datos solo lee lo definitivo…» (los dobles en memoria ya filtran, así que el e2e no ejercita el `where` de Prisma) | Sí |

Intento descartado: quitar la comprobación `estado !== 'FINALIZADA'` de `registroDeAtencion` no hizo fallar nada, porque un borrador siempre tiene `finalizadaEn` nulo y la otra condición lo rechaza igual; es una defensa redundante, no una regla sin prueba.

## 6. Qué no se pudo verificar en la implementación inicial

PostgreSQL no existe en esta sesión: la migración (solo índices) **no se aplicó** y la prueba de integración (`test/integration/clinica/consultar-historia-clinica.repository.spec.ts`: índices y que el acceso a datos no devuelve nada de otra clínica) se omite sin `TEST_DATABASE_URL` y no se ejecutó. Tampoco se midió el p95 < 400 ms con 200 atenciones (NFR-001): lo que sí se probó es que la primera página pide solo 20 registros a cada fuente, con 200 atenciones, y que las páginas recorren todo sin repetir ni saltar. La siembra de datos de dos clínicas contra la base real queda pendiente. Las adendas en la historia tampoco se probaron contra PostgreSQL (la tabla es de la migración de M1-014, sin aplicar). El frontend se probó con `fetch` simulado, no en un navegador.

## 7. Cierre 2 (17-dic-2026): pruebas nuevas

El bloque original de aislamiento y rendimiento pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas). La primera página registró un p95 de 16,5 ms (límite 400 ms).

Después de esa corrida se añadió un consentimiento de B ligado a una atención finalizada de A. Se comprueban el total y los identificadores de A para detectar la pérdida del filtro de clínica del consentimiento aunque se conserve el de la atención. Esta ampliación queda pendiente de ejecución con PostgreSQL.

No se cambió código de `src/`. En `test/integration/clinica/consultar-historia-clinica.repository.spec.ts`:

- **Aislamiento (T006), 2 casos.** Dos clínicas con filas sobre la MISMA mascota (la clínica B tiene atenciones, vacuna, receta emitida, consentimiento y peso que apuntan a la mascota de A): cada clínica ve solo las suyas en las cuatro fuentes y en la curva de peso, y el consentimiento de una atención en borrador no entra (FR-004). Una clínica sin datos no recibe nada.
- **Rendimiento (T016), 1 caso.** Mascota con 200 atenciones finalizadas y 10 vacunas (con sus 10 atenciones), más 100 atenciones de otra clínica; `ConsultarHistoriaClinicaService` con el acceso a datos real de PostgreSQL; 1 consulta de calentamiento y 30 medidas; p95 < 400 ms (con `timeout` de 60 s). El cálculo usa `test/support/p95.ts`.

### Rupturas comprobadas

| Regla | Rotura | Resultado | Restaurado |
| ------ | ------ | ------ | ------ |
| La historia solo lee lo de su clínica | se quitó `clinicaId` del `where` de `atenciones` en `prisma-historia-clinica.repository.ts` | fallaron las 2 pruebas de aislamiento | Sí, SHA-256 igual antes y después |
