<!-- Feature M2-013 -->
# Especificación de pruebas de Consultar tablero de hospitalización

**Caso** TC-013-ConsultarTableroDeHospitalizacion  
**Producto** M2 Agenda y Hospitalización v0.1.0  
**Fecha** 2026-12-12  
**Autor** Codex · **Responsable** Orquestación · **Prioridad** P1  
**Estado** Vuelta 1 verificada por el orquestador el 12-dic-2026: Jest, Supertest (356), Vitest (157 de 157) y PostgreSQL con RabbitMQ (125 de 125). El 14-dic-2026 se agregó en M1 la prueba de que el enlace elige `EVOLUCION`: Vitest de M1, 226 de 226.

[Especificación funcional](../1-functional/consultar_tablero_de_hospitalizacion.md) · [Plan](../2-technical/plan.md) · [Implementación](../3-implementation/implementacion.md)

## Objetivo y entorno

Verificar las jaulas de la sede, el detalle de una estancia y el historial. Supertest abre la aplicación completa con JWT RS256, reloj fijo y un acceso a datos en memoria. La integración usa una base de pruebas de Agenda con las migraciones aplicadas y `TEST_DATABASE_URL`. La prueba de pantalla usa el cliente HTTP de M2 con respuestas simuladas.

Para una comprobación manual, preparar ocho jaulas de varias áreas con tres estancias activas. Registrar el fallecimiento de una mascota hospitalizada. Preparar estancias cerradas en noviembre y usuarios con roles de veterinario, recepción y administración.

## Escenarios de aceptación

| Escenario | Acción y resultado esperado | Prueba automática y resultado |
|---|---|---|
| Ocupación | Abrir el tablero de la sede. Ver ocho jaulas agrupadas y tres ocupantes con mascota, noches, infección y alertas. | E2e «Ocupación» y Vitest «Ocupación y Requiere alta» pasan. |
| Requiere alta | Procesar `MASCOTA_INACTIVADA` para una mascota ingresada. Ver «Requiere alta» junto al ocupante. | E2e «Requiere alta» e integración «Requiere alta: ingreso real de M2-012, MASCOTA_INACTIVADA de M2-011 y lectura del tablero» pasan. Vitest «Ocupación y Requiere alta» comprueba que se ve «Requiere alta» junto al ocupante. |
| Evolución | Elegir «Registrar evolución» como veterinario. Abrir la nueva atención de M1 con la mascota y la estancia. | E2e «Evolución» pasa con la URL exacta. M1 usa `hospitalizacionId` para seleccionar `EVOLUCION`: lo prueba `RegistrarAtencionClinicaPage.test.tsx` de M1, con su ruptura. La navegación integrada entre los dos frontends no tiene prueba automática. |
| Historial | Consultar las cerradas de noviembre. Ver las que se solapan con el mes, incluidas las que empezaron en octubre. La fila muestra ingreso, alta, motivo y noches. | E2e «Historial: noviembre incluye una estancia cerrada que empezó en octubre» e integración «Historial aplica solapamiento local inclusivo al inicio, fin exclusivo y desempate por ID» pasan. Vitest «Historial: aplica los filtros locales y conserva los filtros al paginar» pasa. |

## Límites, permisos y errores

| Caso | Prueba y resultado |
|---|---|
| Refresco y cambio de sede | Vitest «Refresca el tablero a los 60 segundos» y «Al cambiar de sede vuelve a consultar tablero e historial con la sede nueva». La segunda prueba exige ocultar de inmediato los datos de la sede anterior y mostrar la carga. Pasan las dos. El orquestador hizo dos rupturas, el intervalo a 120 s y el vaciado del tablero en cada refresco, y las dos fallaron. |
| Noches locales | Unitarias «Medianoche local», «La zona de la clínica manda» y «Cuenta días de calendario durante un cambio de horario de verano». Pasan. La mutación UTC entrega cero en medianoche. |
| Detalle con tramos | E2e «Detalle» e integración «SC-001 y jaula liberada» pasan con tarifa decimal, fechas y tramos ordenados. El Vitest de apertura del detalle pasa. |
| Aislamiento, roles y consulta | Supertest verifica roles, 401 sin sesión, 403 para tablero sin sede autorizada, 404 para una estancia de otra clínica o sede y 400 para consultas e identificadores inválidos. La integración con UUID compartidos entre clínicas pasa. |
| Contrato | E2e «OpenAPI documenta roles, cabeceras, parámetros, ejemplos de respuesta y errores» pasa. |
| SC-001 | La integración «SC-001 y jaula liberada» encuentra cada estancia activa una sola vez, deja libre la jaula del tramo cerrado y excluye la jaula archivada. |
| NFR-001 | Pasó la integración «NFR-001». El p95 fue de 33,79 ms en 30 lecturas con 60 jaulas y 45 ocupadas. El límite era 300 ms. |
| Carga, vacío, error y menú | Los Vitest comprueban los estados de pantalla, los mensajes de `ErrorApi`, el control de roles y el resaltado exacto al visitar `/hospitalizacion/ingreso`. Pasan. |

## Severidad

| Nivel | Defecto |
|---|---|
| Crítico | Exponer datos de otra sede o clínica, ocultar una estancia activa o mostrar como ocupada una jaula liberada. |
| Mayor | Una marca de alta ausente, un enlace incorrecto, un historial o detalle inaccesible, o un refresco que omite cambios. |
| Menor | Un defecto de presentación que permite completar la consulta y leer sus resultados. |
