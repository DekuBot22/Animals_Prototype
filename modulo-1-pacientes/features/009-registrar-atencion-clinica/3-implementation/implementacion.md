# Implementación: Registrar atención clínica (M1-009)

**Spec**: [registrar_atencion_clinica.md](../1-functional/registrar_atencion_clinica.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Contrato del evento**: [evento-ATENCION_FINALIZADA.md](../2-technical/contracts/evento-ATENCION_FINALIZADA.md) (copia de `docs/contratos-integracion.md` de la raíz, que manda)
**Caso de prueba**: [TC-009-registrar-atencion-clinica.md](../4-testing/TC-009-registrar-atencion-clinica.md)
**Rama**: `feature/M1-009-registrar-atencion-clinica` (la crea el usuario)

Mapa de dónde está el código de M1-009 por capas hexagonales. El veterinario abre una atención (borrador), la completa (motivo, anamnesis, examen físico, diagnósticos, plan, observaciones), la guarda, la descarta o la **finaliza**. Al finalizar, en **una sola transacción**: se corren las reglas, se congelan los precios de los servicios (BR-002), la atención queda `FINALIZADA`, la ficha de la mascota toma el peso del examen y se escribe `ATENCION_FINALIZADA` en el outbox. Vive en el contexto `clinica`.

> Para encontrar todos los archivos: `Ctrl+Shift+F` y buscar `Feature M1-009`. Los archivos compartidos que esta feature tocó llevan `// Feature M1-009` debajo de su marca original (`mascota.ts`, `clinica.module.ts`, `app-clinica.ts`, `schema.prisma`, `App.tsx`, `roles.ts`, `marca-y-aislamiento.spec.ts`).

**Qué NO hace (es de otras features).** Agregar servicios, insumos y vacunas a la atención es **M1-010**; la receta, **M1-011**; los consentimientos, **M1-012**; las adendas, **M1-014**. (M1-010 ya está hecha y agrega las líneas por la API.) Por eso las pruebas de M1-009 siembran las líneas con el acceso a datos. Cuando esas features existan se **enchufan** a la finalización por los puertos de extensión (regla 9 del plan de plataforma), sin editar esta feature.

---

## 1. Recorrido de la finalización

`POST /api/atenciones/{atencionId}/finalizar` con `{ version }`, token de VETERINARIO:

```text
HTTP ─► guards (JWT, @Roles('VETERINARIO'))
     ─► RegistrarAtencionClinicaController   solo traduce HTTP
     ─► RegistrarAtencionClinicaService.finalizar ─► TransaccionPort.ejecutar(tx)
          └─ FinalizarAtencionService.finalizar(actor, atencionId, version, tx)
               1. busca la atención (clinicaId del token); estado BORRADOR y autor = actor
                  (ATENCION_NO_EDITABLE antes que NO_ES_AUTOR; VERSION_EN_CONFLICTO si la versión no es la leída)
               2. reglas: ReglaAlMenosUnServicio (ATENCION_SIN_SERVICIOS) y luego las de las extensiones
               3. congelarPrecios: servicio.resolverPrecio(mascota.tamano) → línea.conPrecioCongelado
               4. atención FINALIZADA (updateMany WHERE estado='BORRADOR' AND version) → 0 filas = VERSION_EN_CONFLICTO
               5. peso: si el examen trae uno distinto, Mascota.conPeso (aunque esté fallecida)
               6. efectos: los de las extensiones y, al final, EfectoPublicarAtencionFinalizada
                    └─ AtencionEventosOutbox ─► FabricaSobres ─► OutboxPort.agregar(tx)
◄─── 200 { estado: 'FINALIZADA', finalizadaEn }
```

Si cualquier paso falla, la transacción se revierte completa: la atención sigue en borrador, sin precio congelado, sin cambio de peso y sin aviso (NFR-001). El relevo del outbox (de la base) lo publica en RabbitMQ con la routing key `pacientes.atencion.finalizada`.

### Puertos de extensión (regla 9)

| Pieza | Qué es |
|---|---|
| `ReglaFinalizacionAtencion.verificar(contexto, tx)` | se ejecuta **antes** de congelar precios; la atención sigue en borrador. Para rechazar lanza un `ErrorDominio` propio (`RECETA_SIN_ITEMS`, `CONSENTIMIENTO_REQUERIDO`...) y M1-009 lo propaga tal cual |
| `EfectoFinalizacionAtencion.aplicar(contexto, tx)` | se ejecuta **después**, dentro de la misma transacción, con la atención ya finalizada y los precios congelados (aquí M1-010 publicará `VACUNA_APLICADA` y M1-011 `RECETA_EMITIDA`) |
| `EXTENSIONES_FINALIZACION_ATENCION_PORT` (adaptador neutro `ExtensionesFinalizacionAtencionRegistro`) | registro en memoria, **vacío al arrancar**. Cada feature inyecta el token y llama `registrarRegla` / `registrarEfecto` en su `onModuleInit` |

> Decisión de implementación (por confirmar): el plan dice «multi-provider por token», pero Nest no soporta varios proveedores bajo un mismo token; se usó este registro neutro con el mismo efecto.

---

## 2. Archivos por capa

### Dominio
| Archivo | Qué hace |
|---|---|
| `src/domain/model/clinica/atencion.ts` | `Atencion` inmutable: `validarInicio` (tipo, `citaId`, `hospitalizacionId`, textos ≤ 5000), `iniciar`, `conBorrador`, `finalizar`, `exigirBorrador`, `exigirAutor` |
| `src/domain/model/clinica/examen-fisico.ts` | `ExamenFisico.desde`: rangos de la spec, todos los problemas juntos; un examen vacío es nulo |
| `src/domain/model/clinica/linea-servicio-insumo.ts` | `LineaServicio` (con `conPrecioCongelado`) y `LineaInsumo` (cantidad como texto); cada una con su `lineaId` |
| `src/domain/model/clinica/contexto-finalizacion-atencion.ts` | lo que reciben reglas y efectos |
| `src/domain/model/clinica/atencion-finalizada.ts` | `datosDeAtencionFinalizada`: mapeo al contrato (importes y cantidades como texto, fechas con offset, nulos) |
| `src/domain/model/registro/mascota.ts` | `conPeso` (M1-004/M1-005 + M1-009): peso de la ficha al finalizar, sin exigir que esté activa |
| `src/domain/errors/*.ts` | `tipo-atencion-invalido` 400, `cita-ya-tiene-atencion` 409, `atencion-no-encontrada` 404, `atencion-no-editable` 409, `no-es-autor` 403, `atencion-sin-servicios` 409, con los mensajes del contrato |
| `src/domain/ports/in/clinica/registrar-atencion-clinica.use-case.ts` | puerto de entrada |
| `src/domain/ports/out/clinica/*.ts` y `ports/out/reloj.port.ts` | acceso a datos de atención, líneas de servicio e insumo; eventos; extensiones; reloj |

### Aplicación
| Archivo | Qué hace |
|---|---|
| `src/application/services/clinica/registrar-atencion-clinica.service.ts` | iniciar, obtener, guardar borrador, finalizar, descartar, listar borradores |
| `src/application/services/clinica/finalizar-atencion.service.ts` | el flujo de la sección 1 |
| `src/application/services/clinica/reglas-base-finalizacion-atencion.ts` | `ReglaAlMenosUnServicio` y `EfectoPublicarAtencionFinalizada` (las dos piezas propias de M1-009 que usan los puertos) |

### Infraestructura
| Archivo | Qué hace |
|---|---|
| `adapters/in/http/clinica/registrar-atencion-clinica.controller.ts` y `atenciones.dto.ts` | los 6 endpoints (`POST/GET /api/atenciones`, `GET/PUT/DELETE /api/atenciones/{id}`, `POST .../finalizar`) con OpenAPI |
| `adapters/in/http/contexto/sede-activa.decorator.ts` | `@SedeActiva()`: la sede validada por el guard contra el token |
| `adapters/out/persistence/clinica/prisma-atencion*.repository.ts` | acceso a datos; siempre con `clinicaId`; escribe con `updateMany` y `estado: 'BORRADOR'` + `version`; `P2002` → `CITA_YA_TIENE_ATENCION` |
| `adapters/out/messaging/atencion-eventos.outbox.ts` | publica por el outbox |
| `adapters/out/clinica/extensiones-finalizacion-atencion.registro.ts` | adaptador neutro de extensiones |
| `adapters/out/sistema/reloj-sistema.ts` | reloj real (las pruebas usan uno fijo) |
| `config/clinica.module.ts` | cableado |
| `prisma/schema.prisma` y `prisma/migrations/20261201000900_registrar_atencion_clinica/migration.sql` | `atencion`, `atencion_servicio`, `atencion_insumo`; CHECK de tipo, estado, evolución ↔ hospitalización, finalizada ↔ hora; índice único parcial de la cita |

### Frontend
`frontend/src/api/atenciones.ts`; `frontend/src/pages/clinica/RegistrarAtencionClinicaPage.tsx` (lista «Mis borradores» + apertura en `/atenciones` y editor en `/atenciones/:atencionId`), `etiquetasDeAtenciones.ts`, `RegistrarAtencionClinica.module.css`, `RegistrarAtencionClinicaPage.test.tsx`; cambios aditivos en `App.tsx` y `lib/roles.ts` (menú «Atención clínica» para VETERINARIO).

### Pruebas
`test/e2e/registrar-atencion-clinica.e2e-spec.ts` (41), `test/contract/atencion-finalizada.publicacion.spec.ts` (11), `test/unit/clinica/registrar-atencion-clinica.dominio.spec.ts` (33), `test/integration/clinica/registrar-atencion-clinica.repository.spec.ts` (6, omitida sin PostgreSQL), bloque «M1-009» de `test/architecture/marca-y-aislamiento.spec.ts`, y el frontend (17). Apoyo: `test/support/{app-atencion,atenciones-memoria,lineas-ejemplo,contrato-atencion-finalizada}.ts`.

---

## 3. Decisiones de implementación (por confirmar)

1. Registro neutro de extensiones en lugar de multi-provider (arriba).
2. Un reloj inyectable (`RELOJ_PORT`) para pruebas con hora fija.
3. `Guardar borrador` reemplaza el borrador completo: lo ausente se borra (examen físico incluido).
4. El orden de errores al editar: atención inexistente → `ATENCION_NO_EDITABLE` (si está finalizada, aunque sea otro veterinario) → `NO_ES_AUTOR` → `VERSION_EN_CONFLICTO`.
5. La pantalla pide el identificador de la mascota (llega por `?mascotaId=&citaId=&hospitalizacionId=` desde M2) y no trae buscador; «Finalizar» guarda lo escrito y luego finaliza con la versión nueva.
6. `GET /api/atenciones` exige `estado=BORRADOR` (único filtro de la spec) y devuelve solo los del veterinario del token.
7. El detalle devuelve las líneas de servicio e insumo; receta, consentimientos y adendas se agregan con M1-011, M1-012 y M1-014.

## 4. Nota 2026-12-04: insumos sin lote

El contrato admite `loteId` y `codigoLote` en `null` en `insumos[]` de `ATENCION_FINALIZADA` cuando el producto no maneja lote (decisión de diseño por confirmar con el equipo; detalle en `010-registrar-servicios-e-insumos-aplicados/3-implementation/implementacion.md`, sección 5). El sobre de M1-009 los publica en `null` para esos insumos. Su prueba de contrato (`test/contract/atencion-finalizada.publicacion.spec.ts`) acepta `null` solo en esos dos campos de los insumos y siempre juntos; en cualquier otro campo obligatorio, `null` sigue siendo error. La copia del contrato de esta feature se actualizó con la raíz.

## 5. Cierre 2 (17-dic-2026): rendimiento con PostgreSQL

El bloque de rendimiento pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas). Con `test/support/p95.ts` se comparte el cálculo con historia y carnet. El p95 fue de 18,3 ms al guardar el borrador (límite 300 ms) y 40,1 ms al finalizar (límite 500 ms).

No se cambió código de `src/`. Archivo nuevo `test/integration/clinica/registrar-atencion-clinica.rendimiento.spec.ts` (T043, NFR-002):

- Arma `RegistrarAtencionClinicaService` con `TransaccionPrisma`, el acceso a datos Prisma, `FabricaSobres` con `ContextoPeticionService`, `OutboxRepository` (outbox real) y las extensiones de M1-010, M1-011 y M1-012 enchufadas como en `ClinicaModule` (vacunas aplicadas con su aviso, receta y consentimientos).
- **Guardar un borrador:** 1 guardado de calentamiento y 30 guardados seguidos de un mismo borrador con su versión; p95 < 300 ms.
- **Finalizar una atención:** 31 atenciones sembradas, cada una con un servicio y una vacuna; 1 de calentamiento y 30 medidas; p95 < 500 ms. Además comprueba lo que se midió: 31 finalizadas, 31 precios congelados, 31 vacunas aplicadas y, en el outbox, 31 `ATENCION_FINALIZADA` y 31 `VACUNA_APLICADA`.
- Cada prueba tiene su `timeout` explícito (60 s y 120 s). La corrida imprime el p95 medido con `console.info`.

### Ruptura comprobada

| Regla | Rotura | Resultado | Restaurado |
| ------ | ------ | ------ | ------ |
| El guardado y la finalización caben en el presupuesto | se agregó una espera de 400 ms antes del `updateMany` de `guardar` en `prisma-atencion.repository.ts` | fallaron las 2 pruebas: guardar un borrador p95 de 494,7 ms (límite 300) y finalizar p95 de 553,2 ms (límite 500) | Sí, SHA-256 igual antes y después |
