# Mapa de features

**Creado**: 2026-11-26  
**Total**: 64 features — M0: 5, M1: 15, M2: 18, M3: 14, M4: 12. Cada caso de uso de los diagramas tiene exactamente una spec y un plan.

## Fases globales

| Fase | Qué se construye | Resultado verificable |
|---|---|---|
| 0 | Repos, entorno local, plataforma técnica de cada servicio (auth, errores, Prisma, RabbitMQ, outbox, inbox) y M0 (M0-001 a M0-005) | Login único y token aceptado por los cinco servicios |
| 1 | Catálogos, datos maestros y servicios REST (M1-001 a M1-008, M2-001 a M2-004, M3-001 a M3-003, M4-001 a M4-006) | Cada módulo administra sus catálogos y expone sus servicios REST |
| 2 | Flujo de consulta, receta y venta de mostrador (M1-009 a M1-012, M2-005 a M2-010, M3-004, M3-006 a M3-012, M4-007 a M4-010) | Flujos 1, 3 y 4 de punta a punta |
| 3 | Hospitalización, recordatorios, contacto del tutor y cierre (M1-013 a M1-015, M2-011 a M2-018, M3-005, M3-013, M3-014, M4-011, M4-012) | Flujos 2 y 5 de punta a punta |
| 4 | Endurecimiento: observabilidad, OpenAPI publicado, pruebas de carga ligeras | Demo completa |

Dentro de cada fase, cada equipo sigue el orden de la columna **Orden** de su módulo (respeta las dependencias).

## Integración entre módulos

```mermaid
flowchart LR
  M0["M0 Plataforma"]
  M1["M1 Pacientes e Historia Clínica"]
  M2["M2 Agenda y Hospitalización"]
  M3["M3 Facturación y Caja"]
  M4["M4 Farmacia e Inventario"]
  M2 -->|"S-M0-01"| M0
  M2 -->|"S-M1-01, S-M1-02"| M1
  M3 -->|"S-M1-01"| M1
  M1 -->|"S-M4-01"| M4
  M3 -->|"S-M4-01"| M4
  M1 -.->|"ATENCION_FINALIZADA, MASCOTA_INACTIVADA, TUTOR_ACTUALIZADO, VACUNA_APLICADA"| M2
  M1 -.->|"ATENCION_FINALIZADA"| M3
  M1 -.->|"ATENCION_FINALIZADA, RECETA_EMITIDA"| M4
  M2 -.->|"ALTA_REGISTRADA"| M3
  M4 -.->|"PRODUCTOS_DISPENSADOS"| M3
  M3 -.->|"VENTA_MOSTRADOR_REGISTRADA"| M4
```

Flecha continua: REST (consulta en el momento, con el token del usuario). Flecha punteada: evento por RabbitMQ.

## Flujos de punta a punta

Se prueban con los cinco servicios levantados al final de la fase indicada (plan de plataforma, estrategia de testing).

### Flujo 1: Consulta con cita y cobro (fase 2)

1. `M2-005` Agendar cita — La recepcionista agenda la cita (consulta a M1 la mascota y la duración del servicio).
2. `M2-008` Registrar llegada del paciente — El tutor llega: la cita pasa a la sala de espera.
3. `M2-009` Consultar sala de espera — El veterinario la toma y la app abre la atención en M1 con `mascotaId` y `citaId`.
4. `M1-010` Registrar servicios e insumos aplicados — Durante la atención, el veterinario registra los servicios e insumos aplicados (con lote de M4 si el producto lo maneja), cada línea con su precio congelado.
5. `M1-009` Registrar atención clínica — El veterinario finaliza la atención; se publica `ATENCION_FINALIZADA` con esas líneas.
6. `M2-010` Marcar cita como atendida — M2 marca la cita `ATENDIDA`.
7. `M3-004` Registrar cargos de la atención — M3 crea los cargos con el recargo que corresponda.
8. `M4-007` Descontar insumos aplicados — M4 descuenta los insumos del lote elegido, o de su lote técnico «sin lote» si el producto no maneja lote.
9. `M3-011` Abrir y cerrar caja — El cajero tiene su caja abierta.
10. `M3-010` Facturar cuenta — El cajero factura la cuenta del tutor (datos vigentes de M1).
11. `M3-012` Registrar pago — El cajero registra el pago.

### Flujo 2: Hospitalización y alta (fase 3)

1. `M2-012` Registrar ingreso a hospitalización — El veterinario ingresa al paciente en una jaula (tarifa congelada en el tramo).
2. `M2-013` Consultar tablero de hospitalización — Desde el tablero registra cada evolución en M1.
3. `M1-009` Registrar atención clínica — Cada evolución (`EVOLUCION` con `hospitalizacionId`) publica `ATENCION_FINALIZADA`.
4. `M3-004` Registrar cargos de la atención — Sus cargos quedan agrupados en la hospitalización.
5. `M4-007` Descontar insumos aplicados — Sus insumos salen del inventario.
6. `M2-014` Trasladar de jaula — Si hace falta, se traslada de jaula (nuevo tramo y nueva tarifa).
7. `M2-015` Registrar alta hospitalaria — El veterinario da de alta; se publica `ALTA_REGISTRADA` con las noches.
8. `M3-005` Liquidar estancia hospitalaria — M3 liquida la estancia por tramo y libera los cargos de la hospitalización.
9. `M3-010` Facturar cuenta — El cajero factura todo junto.
10. `M3-012` Registrar pago — El cajero registra el pago.

### Flujo 3: Receta y dispensación (fase 2)

1. `M1-011` Emitir receta — Al finalizar la atención la receta queda emitida y se publica `RECETA_EMITIDA`.
2. `M4-008` Registrar receta por dispensar — M4 la guarda como receta por dispensar.
3. `M4-009` Dispensar receta — El auxiliar entrega por lote (FEFO) y se publica `PRODUCTOS_DISPENSADOS`.
4. `M3-006` Registrar cargos de dispensación — M3 crea los cargos con el precio de M4.
5. `M3-010` Facturar cuenta — El cajero factura.
6. `M3-012` Registrar pago — El cajero registra el pago.

### Flujo 4: Venta de mostrador (fase 2)

1. `M3-011` Abrir y cerrar caja — El cajero abre su caja.
2. `M3-007` Consultar productos y existencias (M4) — Busca los productos en M4 (precio, impuesto, existencia).
3. `M3-008` Registrar venta de mostrador — Registra la venta, emite la factura y publica `VENTA_MOSTRADOR_REGISTRADA`.
4. `M4-010` Descontar productos vendidos — M4 descuenta por FEFO (el faltante queda en `SIN-LOTE` con alerta).
5. `M3-012` Registrar pago — El cajero registra el pago.

### Flujo 5: Vacuna, recordatorio, autorización y fallecimiento (fase 3)

1. `M1-010` Registrar servicios e insumos aplicados — El veterinario aplica una vacuna con dosis y próxima fecha; se publica `VACUNA_APLICADA`.
2. `M2-016` Programar aviso de próxima vacuna — M2 programa el aviso (o lo guarda sin autorización).
3. `M2-017` Enviar recordatorios (citas y vacunas) — El proceso envía el aviso y los recordatorios de cita por correo.
4. `M1-003` Gestionar tutores — Si el tutor retira su autorización o cambia su correo, se publica `TUTOR_ACTUALIZADO`.
5. `M2-018` Actualizar contacto del tutor — M2 actualiza el contacto y detiene o reactiva los avisos pendientes.
6. `M1-005` Registrar fallecimiento — Si la mascota fallece, se publica `MASCOTA_INACTIVADA`.
7. `M2-011` Cancelar citas de mascota inactiva — M2 cancela citas y avisos y marca la estancia como "requiere alta".

## M0 · Plataforma (núcleo SaaS)

| ID | Caso de uso | Tipo | Fase | Orden | Depende de | Integración |
|---|---|---|---|---|---|---|
| `M0-001` | Iniciar sesión | PANTALLA | 0 | 1 | — | — |
| `M0-002` | Registrar clínica y suscripción | PANTALLA | 0 | 2 | M0-001 | — |
| `M0-003` | Gestionar sedes y datos de la clínica | PANTALLA | 0 | 3 | M0-002 | — |
| `M0-004` | Gestionar usuarios y roles | PANTALLA | 0 | 4 | M0-003 | — |
| `M0-005` | Consultar datos de plataforma | SERVICIO | 0 | 5 | M0-004 | expone `S-M0-01` |

## M1 · Pacientes e Historia Clínica

| ID | Caso de uso | Tipo | Fase | Orden | Depende de | Integración |
|---|---|---|---|---|---|---|
| `M1-001` | Configurar especies y esquemas de vacunas | PANTALLA | 1 | 1 | — | — |
| `M1-002` | Gestionar servicios y precio base | PANTALLA | 1 | 2 | — | — |
| `M1-003` | Gestionar tutores | PANTALLA | 1 | 3 | — | publica `TUTOR_ACTUALIZADO` |
| `M1-004` | Gestionar mascotas | PANTALLA | 1 | 4 | M1-001, M1-003 | publica `TUTOR_ACTUALIZADO` |
| `M1-005` | Registrar fallecimiento | EXTENSION | 1 | 5 | M1-004 | publica `MASCOTA_INACTIVADA` |
| `M1-006` | Consultar paciente y tutor | SERVICIO | 1 | 6 | M1-004 | expone `S-M1-01` |
| `M1-007` | Consultar catálogo de servicios | SERVICIO | 1 | 7 | M1-002 | expone `S-M1-02` |
| `M1-008` | Consultar productos y existencias (M4) | CLIENTE | 1 | 8 | — | usa `S-M4-01` |
| `M1-009` | Registrar atención clínica | PANTALLA | 2 | 9 | M1-002, M1-004 | publica `ATENCION_FINALIZADA` |
| `M1-010` | Registrar servicios e insumos aplicados | INCLUSION | 2 | 10 | M1-009, M1-008, M1-001, M1-007 | publica `VACUNA_APLICADA` |
| `M1-011` | Emitir receta | EXTENSION | 2 | 11 | M1-009, M1-008 | publica `RECETA_EMITIDA` |
| `M1-012` | Firmar consentimiento informado | EXTENSION | 2 | 12 | M1-009, M1-010 | — |
| `M1-013` | Consultar historia clínica | PANTALLA | 3 | 13 | M1-009, M1-010, M1-011, M1-012 | — |
| `M1-014` | Agregar adenda | EXTENSION | 3 | 14 | M1-013 | — |
| `M1-015` | Consultar carnet de vacunación | PANTALLA | 3 | 15 | M1-010, M1-001 | — |

## M2 · Agenda y Hospitalización

| ID | Caso de uso | Tipo | Fase | Orden | Depende de | Integración |
|---|---|---|---|---|---|---|
| `M2-001` | Gestionar horarios de veterinarios | PANTALLA | 1 | 1 | — | usa `S-M0-01` |
| `M2-002` | Gestionar jaulas y tarifas de estancia | PANTALLA | 1 | 2 | M2-001 | — |
| `M2-003` | Consultar paciente y tutor (M1) | CLIENTE | 1 | 3 | — | usa `S-M1-01` |
| `M2-004` | Consultar catálogo de servicios (M1) | CLIENTE | 1 | 4 | — | usa `S-M1-02` |
| `M2-005` | Agendar cita | PANTALLA | 2 | 5 | M2-001, M2-003, M2-004 | — |
| `M2-006` | Consultar agenda | PANTALLA | 2 | 6 | M2-005 | — |
| `M2-007` | Reprogramar o cancelar cita | EXTENSION | 2 | 7 | M2-006 | — |
| `M2-008` | Registrar llegada del paciente | PANTALLA | 2 | 8 | M2-007 | — |
| `M2-009` | Consultar sala de espera | PANTALLA | 2 | 9 | M2-008 | — |
| `M2-010` | Marcar cita como atendida | EVENTO | 2 | 10 | M2-009 | consume `ATENCION_FINALIZADA` |
| `M2-011` | Cancelar citas de mascota inactiva | EVENTO | 3 | 13 | M2-007, M2-012, M2-016 | consume `MASCOTA_INACTIVADA` |
| `M2-012` | Registrar ingreso a hospitalización | PANTALLA | 3 | 11 | M2-002, M2-003 | — |
| `M2-013` | Consultar tablero de hospitalización | PANTALLA | 3 | 14 | M2-012 | — |
| `M2-014` | Trasladar de jaula | EXTENSION | 3 | 15 | M2-013 | — |
| `M2-015` | Registrar alta hospitalaria | PANTALLA | 3 | 16 | M2-014 | publica `ALTA_REGISTRADA` |
| `M2-016` | Programar aviso de próxima vacuna | EVENTO | 3 | 12 | — | consume `VACUNA_APLICADA` |
| `M2-017` | Enviar recordatorios (citas y vacunas) | PROCESO | 3 | 17 | M2-001, M2-005, M2-016 | — |
| `M2-018` | Actualizar contacto del tutor | EVENTO | 3 | 18 | M2-005, M2-016 | consume `TUTOR_ACTUALIZADO` |

## M3 · Facturación y Caja

| ID | Caso de uso | Tipo | Fase | Orden | Depende de | Integración |
|---|---|---|---|---|---|---|
| `M3-001` | Configurar impuestos y facturación | PANTALLA | 1 | 1 | — | — |
| `M3-002` | Configurar recargos | PANTALLA | 1 | 2 | M3-001 | — |
| `M3-003` | Gestionar calendario de festivos | PANTALLA | 1 | 3 | M3-002 | — |
| `M3-004` | Registrar cargos de la atención | EVENTO | 2 | 4 | M3-002, M3-003 | consume `ATENCION_FINALIZADA` |
| `M3-005` | Liquidar estancia hospitalaria | EVENTO | 3 | 12 | M3-004 | consume `ALTA_REGISTRADA` |
| `M3-006` | Registrar cargos de dispensación | EVENTO | 2 | 5 | M3-004 | consume `PRODUCTOS_DISPENSADOS` |
| `M3-007` | Consultar productos y existencias (M4) | CLIENTE | 2 | 6 | — | usa `S-M4-01` |
| `M3-008` | Registrar venta de mostrador | PANTALLA | 2 | 10 | M3-007, M3-010, M3-011 | publica `VENTA_MOSTRADOR_REGISTRADA` |
| `M3-009` | Consultar paciente y tutor (M1) | CLIENTE | 2 | 7 | — | usa `S-M1-01` |
| `M3-010` | Facturar cuenta | PANTALLA | 2 | 8 | M3-001, M3-004, M3-009 | — |
| `M3-011` | Abrir y cerrar caja | PANTALLA | 2 | 9 | — | — |
| `M3-012` | Registrar pago | PANTALLA | 2 | 11 | M3-010, M3-011 | — |
| `M3-013` | Transmitir factura electrónica | EXTENSION | 3 | 13 | M3-010 | — |
| `M3-014` | Anular factura | PANTALLA | 3 | 14 | M3-010, M3-012 | — |

## M4 · Farmacia e Inventario

| ID | Caso de uso | Tipo | Fase | Orden | Depende de | Integración |
|---|---|---|---|---|---|---|
| `M4-001` | Gestionar proveedores | PANTALLA | 1 | 1 | — | — |
| `M4-002` | Gestionar productos | PANTALLA | 1 | 2 | M4-001 | — |
| `M4-003` | Registrar entrada de mercancía | PANTALLA | 1 | 3 | M4-001, M4-002 | — |
| `M4-004` | Consultar existencias y kardex | PANTALLA | 1 | 4 | M4-003 | — |
| `M4-005` | Registrar ajuste de inventario | EXTENSION | 1 | 5 | M4-004 | — |
| `M4-006` | Consultar productos y existencias | SERVICIO | 1 | 6 | M4-004 | expone `S-M4-01` |
| `M4-007` | Descontar insumos aplicados | EVENTO | 2 | 7 | M4-003 | consume `ATENCION_FINALIZADA` |
| `M4-008` | Registrar receta por dispensar | EVENTO | 2 | 8 | — | consume `RECETA_EMITIDA` |
| `M4-009` | Dispensar receta | PANTALLA | 2 | 9 | M4-008, M4-003 | publica `PRODUCTOS_DISPENSADOS` |
| `M4-010` | Descontar productos vendidos | EVENTO | 2 | 10 | M4-009 | consume `VENTA_MOSTRADOR_REGISTRADA` |
| `M4-011` | Consultar alertas de stock y vencimiento | PANTALLA | 3 | 11 | M4-004, M4-002 | — |
| `M4-012` | Generar orden de compra | PANTALLA | 3 | 12 | M4-003, M4-011 | — |
