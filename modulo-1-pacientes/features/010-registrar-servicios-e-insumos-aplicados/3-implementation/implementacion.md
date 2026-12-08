# Implementación: Registrar servicios e insumos aplicados (M1-010)

**Spec**: [registrar_servicios_e_insumos_aplicados.md](../1-functional/registrar_servicios_e_insumos_aplicados.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Contrato del evento**: copia en [contracts/](../2-technical/contracts/) de `docs/contratos-integracion.md` de la raíz, que manda (VACUNA_APLICADA)
**Caso de prueba**: [TC-010-registrar-servicios-e-insumos-aplicados.md](../4-testing/TC-010-registrar-servicios-e-insumos-aplicados.md)

> Para encontrar todos los archivos: buscar `Feature M1-010`. Los archivos compartidos que tocó llevan `// Feature M1-010` debajo de su marca original.

El veterinario agrega y quita servicios del catálogo (M1-002/M1-007) e insumos de Farmacia (M1-008, por `FARMACIA_PORT`) en una atención en borrador; las vacunas llevan lote y dosis del esquema de la especie, con su próxima dosis. Al finalizar (M1-009) se crea una `vacuna_aplicada` por vacuna y se escribe un `VACUNA_APLICADA` en el outbox, todo en la transacción de la finalización.

## 1. Cómo se enchufa a M1-009 (regla 9)

`RegistroDeExtensionesDeServiciosEInsumos` (`onModuleInit`) llama a `registrarEfecto(CrearVacunasAplicadasAlFinalizar)` en el `ExtensionesFinalizacionAtencionRegistro` de M1-009, sin editar su código. El efecto corre después de congelar precios y finalizar, dentro de la misma transacción; si falla, no se finaliza nada. Cambio en M1-009 (aditivo): `FinalizarAtencionService` toma `bloquearBorrador` antes de leer las líneas (ver 3).

## 2. Archivos por capa

| Capa | Archivos |
| ------ | ------ |
| Dominio | `domain/model/clinica/insumo-aplicado.ts` (validaciones, `elegirLote`, `advertenciasDeExistencia`, `resolverDosisAplicada`), `vacuna-aplicada.ts` (`VacunaAplicada`, `datosDeVacunaAplicada`); errores `linea-no-encontrada`, `lote-no-valido`, `dosis-requerida`, `dosis-no-corresponde`, `proxima-dosis-invalida` |
| Puertos | `ports/in/clinica/registrar-servicios-e-insumos-aplicados.use-case.ts`; `ports/out/clinica/vacuna-aplicada.repository.port.ts`, `vacuna-aplicada-eventos.port.ts`; `eliminar` en los puertos de líneas y `bloquearBorrador` en el de atención |
| Aplicación | `registrar-servicios-e-insumos-aplicados.service.ts`, `dosis-del-esquema.ts`, `crear-vacunas-aplicadas-al-finalizar.ts` |
| HTTP | `registrar-servicios-e-insumos-aplicados.controller.ts` (4 endpoints, `@Roles('VETERINARIO')`, `X-Sede-Id` solo al agregar insumo) y `.dto.ts` |
| Datos | `prisma-vacuna-aplicada.repository.ts`; `eliminar`/`bloquearBorrador` en los repositorios de M1-009; migración `20261201001000_registrar_servicios_e_insumos_aplicados`; modelo `VacunaAplicada` en `schema.prisma` |
| Mensajería | `vacuna-aplicada-eventos.outbox.ts` (FabricaSobres + outbox, routing `pacientes.vacuna.aplicada`) |
| Módulo | `clinica.module.ts` (proveedores y exports) |
| Frontend | `pages/clinica/ServiciosEInsumosAplicados.tsx` (sección dentro de «Atención clínica», no pantalla nueva), funciones en `api/atenciones.ts` |

## 3. Decisiones

- **Carrera línea / finalización.** Agregar o quitar una línea y finalizar toman el mismo bloqueo de fila del borrador (`updateMany` con `version: { increment: 0 }` y `estado: 'BORRADOR'`). Si pierde el bloqueo: `ATENCION_NO_EDITABLE`, nada se escribe. Así el aviso lleva exactamente las líneas que quedaron.
- **Lote vencido.** Un lote vence después de su fecha: el que vence hoy se usa; el de ayer es `LOTE_NO_VALIDO`. «Hoy» es la fecha de la clínica (reloj inyectado), no la del servidor.
- **Existencia insuficiente** no bloquea: advertencia `EXISTENCIA_INSUFICIENTE` (suma lo ya agregado del lote).
- **Próxima dosis** = hoy + intervalo de la dosis (nula si no tiene), editable a una fecha posterior a hoy; queda guardada en la línea (BR-002).
- **Idempotencia**: índice único `(clinica_id, insumo_linea_id)` en `vacuna_aplicada`; el `aplicacionId` es la clave de idempotencia para M2.
- **Opcionales del contrato** (`tutor.email`, `tutor.telefono`, `proximaDosisFecha`) viajan como `null`.
- **ATENCION_FINALIZADA** lleva los insumos reales (los de la API); su prueba de contrato de M1-009 sigue pasando y se vuelve a comprobar en la prueba de contrato de VACUNA_APLICADA.

## 5. Corrección 2026-12-04: insumos de productos sin manejo de lote

**Por qué.** El contrato exige `loteId` y `codigoLote` en cada insumo de `ATENCION_FINALIZADA`, pero los productos con `manejaLote = false` no tienen lotes que M1 pueda elegir (M4 los guarda en su lote técnico `SIN-LOTE` y no lo ofrece en S-M4-01): el veterinario no podía agregar ninguno (`LOTE_NO_VALIDO`).

**Decisión de diseño (por confirmar con el equipo)**, tomada por el orquestador y escrita en `docs/contratos-integracion.md`: para productos con `manejaLote = false`, en `ATENCION_FINALIZADA` `insumos[]` y en `PRODUCTOS_DISPENSADOS` `items[]`, `loteId` y `codigoLote` van en `null`; para productos con `manejaLote = true` son obligatorios. Farmacia descuenta las unidades sin lote de su lote técnico «sin lote» de la sede. `VACUNA_APLICADA` no cambia (las vacunas siempre manejan lote). En S-M4-01, `lotes[]` nunca incluye el lote técnico (viene vacío si el producto no maneja lote) y `lotes[].fechaVencimiento` es `AAAA-MM-DD`, nunca `null`.

**Qué cambió en M1-010**

- **Reglas** (`elegirLote`, ahora con el producto completo y `loteId: string | null`; devuelve el lote o `null`):
  - Producto sin manejo de lote y sin `loteId` (ausente o `null`): se agrega sin lote.
  - Producto sin manejo de lote con `loteId`: `DATOS_INVALIDOS` (campo `loteId`). Decisión de implementación (por confirmar): se rechaza en vez de ignorarlo, para no guardar un lote que no corresponde.
  - Producto con lote sin `loteId`: `DATOS_INVALIDOS` (campo `loteId`, «Elija el lote: este producto maneja lote»). Con `loteId` se valida como siempre (`LOTE_NO_VALIDO` si no es del producto, no está en la sede o está vencido).
  - Una vacuna siempre exige lote aunque M4 informe `manejaLote = false` (defensivo; `VacunaAplicada.desdeLinea` también lo comprueba).
  - `validarInsumoPedido` ya no exige `loteId`; si viene, debe ser un identificador.
- **Existencia insuficiente sin lote** (decisión de implementación por confirmar): se compara la `existenciaSede` del producto con lo ya agregado de ese producto sin lote más lo nuevo (no hay lote que comparar).
- **DTO y controlador**: `loteId` pasa a opcional y admite `null`; descripción de Swagger actualizada.
- **Dominio y acceso a datos**: `LineaInsumo.loteId`/`codigoLote` y `InsumoFinalizadoDatos` son `string | null`; el acceso a datos de `atencion_insumo` guarda `null`.
- **Base de datos**: migración nueva `prisma/migrations/20261204001600_insumo_sin_lote/migration.sql` (no edita las existentes): `lote_id` y `codigo_lote` de `atencion_insumo` pasan a admitir nulo, con `CHECK atencion_insumo_lote_chk` (los dos nulos o los dos con valor, y el código no vacío). `schema.prisma`: `loteId String?`, `codigoLote String?`. Validada con `prisma validate`; **no aplicada** (sin PostgreSQL).
- **Pantalla** (`ServiciosEInsumosAplicados.tsx`): no pide lote cuando el producto no lo maneja (`manejaLote = false` y no es vacuna) y no envía `loteId`; `ProductoDeFarmaciaApi` trae `manejaLote`.
- **Pruebas**: el caso e2e que fijaba `LOTE_NO_VALIDO` para la jeringa se reemplazó (ahora se acepta sin lote); se agregaron los casos de la tabla TC-010 (filas 17 a 24). Reglas comprobadas rompiéndolas a propósito (producto con lote sin `loteId` pasa; producto sin lote con `loteId` pasa): la prueba falló en ambos casos y se restauró.

## 4. Qué no se pudo verificar

PostgreSQL y RabbitMQ no existen en esta sesión: la migración se validó con `prisma validate` pero **no se aplicó**; la prueba de integración (`test/integration/clinica/registrar-servicios-e-insumos-aplicados.repository.spec.ts`) se omite sin `TEST_DATABASE_URL` y no se ejecutó. Los dobles en memoria no modelan concurrencia real: la carrera se prueba simulando que otra transacción cambia la atención antes del bloqueo.
