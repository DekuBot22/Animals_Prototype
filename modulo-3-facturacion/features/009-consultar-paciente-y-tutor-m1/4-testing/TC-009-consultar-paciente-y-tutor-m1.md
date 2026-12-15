<!-- Feature M3-009 -->
# Casos de prueba de la consulta del tutor

**TC-009-consultar-paciente-y-tutor-m1** · 15 de diciembre de 2026 · Animals Prototype, Facturación y Caja 0.1.0 · Autor Codex · Revisión de Orquestación · P1 · En revisión.

[Especificación](../1-functional/consultar_paciente_y_tutor_m1.md) · [Plan y decisiones](../2-technical/plan.md#notes) · [Implementación](../3-implementation/implementacion.md)

## Objetivo y entorno

Verificar la consulta de datos vigentes y el tratamiento de fallos sin datos supuestos. Aplicación completa con JWT de prueba, Prisma y puerto de Pacientes simulados. El cliente real se prueba con servidor HTTP local. Ruta `GET /api/pacientes/tutores/{tutorId}`. Los escenarios tienen el mismo nombre en `test/unit/facturas/consultar-paciente-y-tutor-m1.service.spec.ts`, `test/contract/s-m1-01.client.contract.spec.ts` y `test/e2e/consultar-paciente-y-tutor-m1.e2e-spec.ts`.

## Flujos de aceptación

| Caso y prueba | Pasos y datos | Resultado esperado | Resultado observado |
|---|---|---|---|
| US1.1 Datos | Consultar como CAJERO sin sede. M1 responde correo y dirección. | 200 con los datos actuales para la factura. | Pasa la consulta. Se reciben los nueve campos, incluyendo ana@example.test y Calle 20 # 10-40. La copia en factura queda para M3-010. |
| US1.2 No existe | Solicitar un tutor inexistente con 404 estructurado. | 404 TUTOR_NO_ENCONTRADO sin reintento. | Pasa. «El tutor no existe en la clínica.» Seis respuestas de negocio no abren el circuito. |
| US1.3 M1 caído | Dejar la consulta sin respuesta con timeout de 500 ms. Reintentar. | 424 PACIENTES_NO_DISPONIBLE sin datos supuestos. | Pasa la consulta. «Pacientes no respondió a tiempo. Intente de nuevo en unos segundos.» El reintento funciona. La ausencia de emisión queda para M3-010. |

## Límites y controles

| Prueba | Acción y resultado real |
|---|---|
| Unitarias DatosAdquiriente y contrato «200 malformado» | Pasan. Se conservan los nulos permitidos. Omitir ciudad o enviar número de documento numérico, UUID o enum inválido produce 424. |
| Contrato «Datos», «error de red», «HTTP», «404 fuera de contrato» | Pasan. Salen las tres cabeceras de integración de M1 y no sale `X-Sede-Id`, aun con sede activa. Tras un corte de conexión se obtienen los datos nuevos al reintentar. Los errores inesperados se traducen a 424. |
| E2E «ADMIN_CLINICA», «Exige sesión», «Id inválido», «OpenAPI» | Pasan. 200 sin sede, 401 sin sesión, 403 para VETERINARIO, 404 local sin consultar a M1 y documentación en /docs. |
| Pila completa «la consulta del tutor llega a M1 sin X-Sede-Id…» | Pasa. Sin reemplazar el puerto, con X-Sede-Id en la petición, el servidor de M1 no lo recibe, sí recibe `Authorization`, FACTURACION y la correlación, y el de M4 no recibe llamadas. |
| Contrato «HTTP 201, 204 y 302 fuera de contrato» y «404 fuera de contrato» con `detalles` o `ruta` mal formados | Pasan. Se traducen a 424 y cuentan como fallo: al quinto se abre el circuito. |
| NFR-001 «al quinto fallo», «M1 caído» y entorno | Pasan. Timeout de 500 ms, circuito abierto al quinto fallo, ninguna llamada adicional a 29 999 ms y una prueba exitosa a los 30 000 ms simulados. |

**SC-001** Con las correcciones de la auditoría pasan 58 de 58 pruebas de la selección (unitarias y contrato) y 8 de 8 e2e (7 con M1 simulado y 1 de pila completa con un servidor local). Severidad crítica para datos de otro tutor o supuestos y mayor para errores de traducción.
