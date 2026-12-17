# Implementación: Firmar consentimiento informado (M1-012)

**Spec**: [firmar_consentimiento_informado.md](../1-functional/firmar_consentimiento_informado.md)
**Plan**: [plan.md](../2-technical/plan.md) · **Plan base**: [plan-tecnico-base.md](../../../docs/plan-tecnico-base.md)
**Caso de prueba**: [TC-012-firmar-consentimiento-informado.md](../4-testing/TC-012-firmar-consentimiento-informado.md)

> Para encontrar todos los archivos: buscar `Feature M1-012`. Los archivos compartidos que tocó llevan `// Feature M1-012` debajo de su marca original.

El veterinario autor registra, en el borrador de su atención, el consentimiento que firmó el tutor o la persona que él autorizó en el momento (texto aceptado, firmante con nombre, documento, tipo de firmante y relación con el tutor, y firma PNG de hasta 200 KB). Un consentimiento firmado no se modifica ni se borra. Si algún servicio de la atención `requiereConsentimiento`, la atención no se finaliza sin al menos un consentimiento. El consentimiento se consulta para imprimirlo. No publica avisos.

## 1. Cómo se enchufa a M1-009 (regla 9)

`RegistroDeExtensionesDeConsentimiento` (`onModuleInit`, idempotente) llama en el `ExtensionesFinalizacionAtencionRegistro` de M1-009 a:

- `registrarRegla(ReglaConsentimientoRequerido)`: antes de congelar precios; si alguna línea de servicio tiene `requiereConsentimiento` (copia del catálogo de M1-002, no el tipo de atención, BR-001) y la atención no tiene ningún consentimiento, lanza `CONSENTIMIENTO_REQUERIDO` (409) y M1-009 lo propaga sin cambiar nada.
- `registrarComplementoDeDetalle(ConsentimientosEnDetalleDeAtencion)`: el campo `consentimientos` de `GET /api/atenciones/{id}` (lista sin la imagen de la firma; vacía si no hay).

No registra ningún efecto. No se editó el código de M1-009 ni de M1-010/M1-011; la regla 9 de M1-009 sigue pasando.

## 2. Archivos por capa

| Capa | Archivos |
| ------ | ------ |
| Dominio | `domain/model/clinica/consentimiento-informado.ts` (`ConsentimientoInformado`, `validarConsentimiento`, `resumenDe`), `firma-png.ts` (`validarFirmaPng`, `firmaABase64`); errores `firma-invalida` 400, `consentimiento-no-encontrado` 404, `consentimiento-requerido` 409 |
| Puertos | `ports/in/clinica/firmar-consentimiento-informado.use-case.ts`; `ports/out/clinica/consentimiento.repository.port.ts` (solo `crear`, `buscar`, `listarPorAtencion`, `contarPorAtencion`: FR-003) |
| Aplicación | `firmar-consentimiento-informado.service.ts`, `consentimiento-requerido-al-finalizar.ts` (`ReglaConsentimientoRequerido`), `consentimientos-en-detalle-de-atencion.ts` |
| HTTP | `firmar-consentimiento-informado.controller.ts` (2 endpoints) y `.dto.ts` |
| Datos | `prisma-consentimiento.repository.ts`; migración `20261201001200_firmar_consentimiento_informado`; modelo `Consentimiento` en `schema.prisma` |
| Enchufe y módulo | `registro-de-extensiones-de-consentimiento.ts`; `clinica.module.ts` |
| Base | `config/aplicacion.ts`: límite del cuerpo JSON a 1 MB (ver 4) |
| Frontend | `pages/clinica/FirmarConsentimientoInformado.tsx` (sección dentro de «Atención clínica», no pantalla nueva), `FirmaEnCanvas.tsx`, `plantillasDeConsentimiento.ts`, `ConsentimientoParaImprimir.tsx` (ruta `/consentimientos/:id/imprimir`); funciones y tipos en `api/atenciones.ts`; ruta en `App.tsx`; la sección en `RegistrarAtencionClinicaPage.tsx` |
| Pruebas | `test/e2e/firmar-consentimiento-informado.e2e-spec.ts` (25), `test/unit/clinica/firmar-consentimiento-informado.service.spec.ts` (8), `test/integration/clinica/firmar-consentimiento-informado.repository.spec.ts` (2, omitida sin PostgreSQL), bloque «M1-012» de `test/architecture/marca-y-aislamiento.spec.ts` (7), frontend `FirmarConsentimientoInformado.test.tsx` (13). Apoyo: `test/support/{consentimientos-memoria,firma-ejemplo}.ts` y cambios aditivos en `app-atencion.ts` |

## 3. Decisiones

- **Firmante** (notas de diseño del plan): `firmante.tipo` = `TUTOR` | `AUTORIZADO`; `relacionConTutor` es texto libre y opcional (hasta 100 caracteres), solo con `AUTORIZADO` (con `TUTOR` es `DATOS_INVALIDOS`). El documento usa las reglas de `DocumentoIdentidad` de M1-003 (`DOCUMENTO_INVALIDO` si no cuadra).
- **Firma**: base64 sin prefijo `data:`; 200 KB = 204800 bytes de imagen decodificada (204800 vale, 204801 no); debe ser un PNG de verdad (cabecera, IHDR y cierre IEND). Cualquier fallo es `FIRMA_INVALIDA` con el mismo mensaje. Se guarda byte a byte; el texto se guarda sin recortar (NFR-001).
- **Hora**: `firmado_en` sale del reloj inyectado (`RELOJ_PORT`) y se informa con el offset de la zona de la clínica.
- **Exigencia**: FR-002 pide «al menos un consentimiento» por atención; basta uno aunque haya varios servicios que lo requieran. `servicioLineaId` es opcional y solo informativo.
- **Orden de errores** como M1-009/M1-011: no existe → `ATENCION_NO_EDITABLE` → `NO_ES_AUTOR` → datos → línea. Firmar toma el bloqueo del borrador (`bloquearBorrador`) como M1-010/M1-011: si la atención se finalizó entre tanto, `ATENCION_NO_EDITABLE` y no se guarda nada. Firmar no cambia la `version` de la atención.
- **Inmutabilidad (FR-003)**: no hay endpoint, método de puerto ni consulta que cambie o borre un consentimiento (probado: PUT/PATCH/DELETE responden `RUTA_NO_ENCONTRADA`). Una atención finalizada no admite más (`ATENCION_NO_EDITABLE`).
- **Impresión**: la pueden pedir VETERINARIO y ADMIN_CLINICA de la clínica (cualquier consentimiento de la clínica, no solo el autor), como el plan. La ruta de pantalla se restringe a quien ve «Atención clínica» (como la receta); no se tocó `roles.ts`.
- **Pantalla**: la sección solo aparece si algún servicio lo requiere o ya hay firmados; el texto fijo por tipo está en `plantillasDeConsentimiento.ts` (textos míos, por revisar con la clínica según `docs/verificacion-coherencia.md`).

## 4. Decisiones de implementación por confirmar

1. **Límite del cuerpo JSON a 1 MB** en `config/aplicacion.ts` (archivo de la BASE). Con el límite de Express (100 KB) una firma de 200 KB en base64 (~273 KB) no llegaba, y una de 500 KB daba 413 genérico en vez de `FIRMA_INVALIDA`. Quien replica la base en los otros módulos debe decidir si lo copia.
2. **Descartar un borrador borra sus consentimientos** (`ON DELETE CASCADE`), igual que la receta: la atención nunca existió para el historial. Alternativa: impedir descartar un borrador con consentimiento firmado (cambiaría M1-009).
3. `servicio_linea_id` **sin llave foránea**, para que quitar la línea del borrador no toque ni bloquee un consentimiento firmado.
4. **Sin clave única** además del `id` (el plan pedía «índices únicos con `clinica_id`»): una atención puede tener varios consentimientos; solo hay índice `(clinica_id, atencion_id, firmado_en)`.
5. Límites inventados: texto 10000, nombre 200, relación 100 caracteres.
6. La inmutabilidad no está reforzada con un disparador en la base (sin PostgreSQL para probarlo): la garantiza la aplicación (sin operaciones de cambio) y la arquitectura la vigila con una prueba.
7. La prueba de contrato no aplica (no hay evento propio).

## 5. Reglas críticas probadas rompiéndolas

| Regla | Rotura | Pruebas que fallaron | Restaurado |
| ------ | ------ | ------ | ------ |
| No se finaliza sin consentimiento (SC-001) | la regla compara `=== -1` en vez de `=== 0` | e2e: 6 (Bloqueo sin firma, SC-001, Se exige por servicio, Quitar el servicio, El bloqueo no cambia nada, Firma inválida); unitaria: 1 | Sí: 25 e2e y 8 unitarias pasan |
| La firma es un PNG de hasta 200 KB | se quitó el tope de longitud base64 y el tope de bytes se multiplicó por 4 | e2e: 2 (Firma inválida 500 KB y límites); unitaria: 1 | Sí |

## 6. Qué no se pudo verificar en la implementación inicial

PostgreSQL y RabbitMQ no existen en esta sesión: la migración se validó con `prisma validate` y `prisma generate` (motores falsos) pero **no se aplicó**; la prueba de integración (`test/integration/clinica/firmar-consentimiento-informado.repository.spec.ts`) se omite sin `TEST_DATABASE_URL` y no se ejecutó (comprueba índice, CHECK y cascada; el CHECK de la firma en bytea no se ejercitó). El lienzo de firma se probó con un `canvas` simulado: no se probó con dedo, lápiz ni ratón en un navegador real, ni la impresión. Los dobles no modelan concurrencia real.

## 7. Cierre 2 (17-dic-2026): pruebas nuevas

El bloque de aislamiento pasa con PostgreSQL real (`pruebas-reales.ps1`, 17-dic-2026: 137 de 141, 4 omitidas).

No se cambió código de `src/`. En `test/integration/clinica/firmar-consentimiento-informado.repository.spec.ts` se agregó el bloque «aislamiento entre clínicas del consentimiento» (3 casos): `crear` guarda la firma PNG en su clínica; `buscar`, `listarPorAtencion` y `contarPorAtencion` con la clínica ajena (y los ids de la otra) no devuelven nada, y la lista no trae la imagen; varios consentimientos se cuentan y se listan en orden solo para su clínica. Cierra T007 y T012.

### Ruptura comprobada

| Regla | Rotura | Resultado | Restaurado |
| ------ | ------ | ------ | ------ |
| Un consentimiento solo lo ve su clínica | se quitó `clinicaId` del `where` de `listarPorAtencion` y de `contarPorAtencion` en `prisma-consentimiento.repository.ts` | fallaron 2 de las 3 pruebas nuevas (la otra, `crear`/`buscar`, no usa esos dos `where`) | Sí, SHA-256 igual antes y después |
