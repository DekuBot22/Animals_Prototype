# Implementación: Emitir receta (M1-011)

**Spec**: [emitir_receta.md](../1-functional/emitir_receta.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Contrato del evento**: copia en [contracts/](../2-technical/contracts/) de `docs/contratos-integracion.md` de la raíz, que manda (RECETA_EMITIDA)
**Caso de prueba**: [TC-011-emitir-receta.md](../4-testing/TC-011-emitir-receta.md)

> Para encontrar todos los archivos: buscar `Feature M1-011`. Los archivos compartidos que tocó llevan `// Feature M1-011` debajo de su marca original.

El veterinario arma la receta en el borrador de la atención (medicamentos de Farmacia o externos, vigencia de 1 a 90 días, por defecto 30). Al finalizar (M1-009) la receta recibe su consecutivo `RX-NNNNNN`, queda `EMITIDA` e inmutable, y se escribe `RECETA_EMITIDA` en el outbox, todo en la transacción de la finalización. La receta emitida se imprime en `/recetas/:recetaId/imprimir`.

## 1. Cómo se enchufa a M1-009 (regla 9)

`RegistroDeExtensionesDeReceta` (`onModuleInit`, idempotente) llama en el `ExtensionesFinalizacionAtencionRegistro` de M1-009 a:

- `registrarRegla(ReglaRecetaConAlMenosUnItem)`: antes de congelar precios; si hay receta debe tener al menos un ítem (`RECETA_SIN_ITEMS`) y el veterinario, tarjeta profesional.
- `registrarEfecto(EmitirRecetaAlFinalizar)`: después, en la misma transacción; toma el consecutivo `RECETA` (`CONSECUTIVO_PORT`, tabla `contador_consecutivo`, columna `ultimo_valor`), emite la receta y escribe el aviso. Si algo falla se revierte toda la finalización: sin hueco en el consecutivo y sin aviso sin receta.
- `registrarComplementoDeDetalle(RecetaEnDetalleDeAtencion)`: **tercer punto de extensión, nuevo**, para que `GET /api/atenciones/{id}` devuelva el campo `receta` sin que M1-009 importe nada de receta (la prueba de arquitectura de M1-009, regla 9, sigue pasando).

## 2. Archivos por capa

| Capa | Archivos |
| ------ | ------ |
| Dominio | `domain/model/clinica/receta.ts` (`Receta`, `emitir`, `validarVencimientoEnDias`, `sumarDias`, `validarRecetaEditada`, `datosDeRecetaEmitida`), `item-receta.ts` (`ItemReceta`, `validarItemsDeReceta`, `normalizarCantidad`); errores `receta-sin-items`, `vencimiento-receta-invalido`, `receta-no-encontrada` |
| Puertos | `ports/in/clinica/emitir-receta.use-case.ts`; `ports/out/clinica/receta.repository.port.ts`, `receta-item.repository.port.ts`, `receta-eventos.port.ts`; `ComplementoDeDetalleDeAtencion` en el puerto de extensiones de M1-009 |
| Aplicación | `emitir-receta.service.ts`, `emitir-receta-al-finalizar.ts` (regla y efecto), `receta-en-detalle-de-atencion.ts` |
| HTTP | `emitir-receta.controller.ts` (3 endpoints) y `.dto.ts` |
| Datos | `prisma-receta.repository.ts`, `prisma-receta-item.repository.ts`; migración `20261201001100_emitir_receta`; modelos `Receta` y `RecetaItem` en `schema.prisma` |
| Mensajería | `receta-eventos.outbox.ts` (FabricaSobres + outbox, routing `pacientes.receta.emitida`); `RECETA_EMITIDA` ya estaba declarado en `modulo.config.ts` |
| Módulo | `clinica.module.ts` (proveedores, controlador y exports) |
| Frontend | `pages/clinica/EmitirReceta.tsx` (sección dentro de «Atención clínica»), `RecetaParaImprimir.tsx` (ruta `/recetas/:recetaId/imprimir`), `fechaDeReceta.ts`; funciones y tipos en `api/atenciones.ts`; ruta en `App.tsx` |

Cambios en archivos de M1-009 (aditivos): puerto y registro de extensiones (complementos), `RegistrarAtencionClinicaService` (último parámetro opcional `extensiones`; `obtener` agrega los complementos al detalle). No se tocó ningún archivo de la base.

## 3. Decisiones

- **Una receta por atención**: índice único `(clinica_id, atencion_id)`. Guardar de nuevo reemplaza los ítems y conserva la receta; dos PUT a la vez no crean dos.
- **Carrera PUT / finalización**: el PUT toma el mismo bloqueo de fila del borrador (`bloquearBorrador`) y relee la versión después del bloqueo; si perdió, `ATENCION_NO_EDITABLE`.
- **Vencimiento**: `vence_en` = día local de la clínica (zona del token) en que se emite + `venceEnDias`. A las 22:55 del 1 dic en Bogotá (03:55Z del 2) vence el 31 dic, no el 1 ene.
- **Cantidad** como texto decimal > 0 con hasta 2 decimales (`numeric(10,2)`); nunca número JSON.
- **Sin receta no hay consecutivo ni aviso**: el efecto no hace nada y la atención se finaliza como antes.
- **Descartar el borrador** borra la receta (cascada).
- **ERROR_INESPERADO**: un fallo imprevisto en la finalización responde 422, nunca 5xx (regla de la plataforma).

## 4. Decisiones que se piden confirmar

1. Columnas extra `vence_en_dias` (los días pedidos mientras es borrador) y `orden` (posición del ítem) en `receta` / `receta_item`.
2. `version` del PUT es la de la **atención** (no sube); la `version` de la respuesta es la de la receta.
3. `GET /api/recetas/{id}` de un borrador responde 404 `RECETA_NO_ENCONTRADA`: solo se imprime lo emitido.
4. Sin `tarjetaProfesional` en el token no se receta: `DATOS_INVALIDOS` (campo `tarjetaProfesional`).
5. El PUT **no llama a Farmacia**: el `productoId` viene del buscador de M1-008 (proxy con sede). Validarlo exigiría `X-Sede-Id`, que el plan no pide; si se quiere, inyectar `FARMACIA_PORT` y exigir la sede.
6. Límites de texto inventados: descripción 200, unidad 40, indicaciones 500, observaciones 2000.
7. La prueba de contrato se llama `.spec.ts` (el plan decía `.contract-spec.ts`, que Jest no recoge).
8. Los ítems se reemplazan completos y sus `itemId` se regeneran en cada PUT.
9. La ruta de impresión del frontend se restringe a quien ve «Atención clínica» (VETERINARIO); el endpoint admite además RECEPCIONISTA y ADMIN_CLINICA, pero no se tocó `roles.ts` ni los menús.

## 5. Reglas críticas probadas rompiéndolas

| Regla | Rotura | Pruebas que fallaron | Restaurado |
| ------ | ------ | ------ | ------ |
| El vencimiento cuenta desde el día de la clínica | `emitir` usa `ahora.toISOString().slice(0,10)` (día UTC) | e2e: 3 (Receta emitida, El vencimiento cuenta desde el día de la clínica, Impresión); unitaria y contrato: 5 | Sí: 27 e2e + 20 unitarias + 12 contrato pasan |
| La regla rechaza una receta sin ítems antes de finalizar | se quitó la verificación de `ReglaRecetaConAlMenosUnItem` | unitaria «la regla no dice nada si no hay receta, y rechaza la que quedó sin ítems o sin tarjeta» (el e2e no llega a ese camino: el PUT ya rechaza listas vacías) | Sí |

## 6. Qué no se pudo verificar en la implementación inicial

PostgreSQL y RabbitMQ no existen en esta sesión: la migración se validó con `prisma validate` y `prisma generate` (motores falsos) pero **no se aplicó**; la prueba de integración (`test/integration/clinica/emitir-receta.repository.spec.ts`) se omite sin `TEST_DATABASE_URL` y no se ejecutó (solo comprueba índices, CHECK y cascada del catálogo; el aislamiento por clínica se cubre por la prueba de arquitectura y los dobles). Los dobles no modelan concurrencia real: la carrera se simula cambiando la receta antes del bloqueo. El frontend se probó con `fetch` simulado, no en un navegador ni imprimiendo.

## 7. Cierre 2 (17-dic-2026): pruebas nuevas

El bloque de seis casos pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas).

No se cambió código de `src/`. En `test/integration/clinica/emitir-receta.repository.spec.ts` se agregó el bloque «aislamiento entre clínicas de la receta» (6 casos, apoyado en `test/support/sembrar-clinica.ts`): `buscar`, `buscarPorAtencion` y los ítems de una clínica no ven la receta de la otra; `guardarBorrador`, `emitir` y `eliminarBorrador` con la clínica ajena no cambian nada (con la propia, sí); dos clínicas pueden emitir el mismo `RX-000001`; `reemplazar` ítems con la clínica ajena falla y no toca los de la dueña; `crear` guarda la clínica indicada en los datos de la receta. En ese caso, el filtro de lectura lo aplica `buscar`. El orquestador revisa T008 y T015.

### Ruptura comprobada

| Regla | Rotura | Resultado | Restaurado |
| ------ | ------ | ------ | ------ |
| La receta solo se lee y se emite en su clínica | se quitó `clinicaId` del `where` de `buscar` y de `emitir` en `prisma-receta.repository.ts` | fallaron 3 de las 6 pruebas nuevas (lectura ajena, emisión ajena y la consulta con `buscar` posterior a `crear`) | Sí, SHA-256 igual antes y después |
