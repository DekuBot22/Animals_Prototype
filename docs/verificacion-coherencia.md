# Verificación de coherencia

**Fecha**: 2026-11-26  
**Cómo**: las specs, los planes y los contratos se generan desde un único modelo de datos; un verificador automático compara ese modelo con los tableros de casos de uso, el catálogo de integración y las reglas del plan de plataforma, y después revisa todos los enlaces del paquete.

## Resultado

**17 de 17 verificaciones sin errores.**

| # | Verificación | Resultado | Avisos |
|---|---|---|---|
| 1 | Identificadores únicos y numeración consecutiva por módulo | Correcto |  |
| 2 | Cada caso de uso de los tableros tiene exactamente una spec (y viceversa) | Correcto |  |
| 3 | Relaciones «include» / «extend» apuntan a un caso base del mismo módulo | Correcto |  |
| 4 | Dependencias existen, no tienen ciclos y respetan el orden de fases | Correcto |  |
| 5 | Eventos: publicadores, consumidores, colas y routing keys coherentes | Correcto |  |
| 6 | Servicios REST: proveedor, consumidores y sentido permitido (sin ciclos) | Correcto |  |
| 7 | Regla 3: ningún consumidor de eventos ni proceso llama por REST | Correcto |  |
| 8 | Tablas: un solo creador, existen y su dueño está en las dependencias | Correcto |  |
| 9 | Códigos de error definidos, del módulo correcto y con el mismo HTTP en todos los módulos | Correcto |  |
| 10 | Endpoints: roles válidos, rutas únicas, prefijos y historias existentes | Correcto |  |
| 11 | Requisitos numerados sin huecos, historias con escenarios y al menos una P1 | Correcto |  |
| 12 | Referencias en el texto: IDs de features y nombres de eventos existen | Correcto |  |
| 13 | Diccionario: toda tabla mencionada existe en algún módulo | Correcto |  |
| 14 | Fases: M0 en la fase 0 y cada flujo de punta a punta completo en su fase | Correcto |  |
| 15 | Spec: ningún detalle técnico prohibido (FN.PROHIBIDO_EN_SPEC) | Correcto |  |
| 16 | Spec: ningún artículo doble (el el, un la, del el...) | Correcto |  |
| 17 | Spec: sin palabras repetidas ni frases rotas (con con, con sin, contrato la...) | Correcto |  |

Enlaces relativos revisados en todos los `.md`: todos resuelven.

## Detalle

### 1. Identificadores únicos y numeración consecutiva por módulo

Sin errores.

### 2. Cada caso de uso de los tableros tiene exactamente una spec (y viceversa)

Sin errores.

### 3. Relaciones «include» / «extend» apuntan a un caso base del mismo módulo

Sin errores.

### 4. Dependencias existen, no tienen ciclos y respetan el orden de fases

Sin errores.

### 5. Eventos: publicadores, consumidores, colas y routing keys coherentes

Sin errores.

### 6. Servicios REST: proveedor, consumidores y sentido permitido (sin ciclos)

Sin errores.

### 7. Regla 3: ningún consumidor de eventos ni proceso llama por REST

Sin errores.

### 8. Tablas: un solo creador, existen y su dueño está en las dependencias

Sin errores.

### 9. Códigos de error definidos, del módulo correcto y con el mismo HTTP en todos los módulos

Sin errores.

### 10. Endpoints: roles válidos, rutas únicas, prefijos y historias existentes

Sin errores.

### 11. Requisitos numerados sin huecos, historias con escenarios y al menos una P1

Sin errores.

### 12. Referencias en el texto: IDs de features y nombres de eventos existen

Sin errores.

### 13. Diccionario: toda tabla mencionada existe en algún módulo

Sin errores.

### 14. Fases: M0 en la fase 0 y cada flujo de punta a punta completo en su fase

Sin errores.

### 15. Spec: ningún detalle técnico prohibido (FN.PROHIBIDO_EN_SPEC)

Sin errores.

### 16. Spec: ningún artículo doble (el el, un la, del el...)

Sin errores.

### 17. Spec: sin palabras repetidas ni frases rotas (con con, con sin, contrato la...)

Sin errores.

## Cambios hechos durante la revisión

| Cambio | Por qué |
|---|---|
| Nuevo caso de uso M2-018 «Actualizar contacto del tutor» y evento `TUTOR_ACTUALIZADO` (M1-003 y M1-004) | Sin él, un tutor que retira su autorización o cambia de correo seguiría recibiendo avisos programados hasta un año antes (protección de datos, Ley 1581 de 2012). También cubre el cambio de tutor de una mascota. |
| M0-005 «Consultar datos de plataforma» (S-M0-01) dibujado en los tableros | M2 necesita la lista de veterinarios y sedes de M0; ahora el servicio tiene spec y aparece en el mapa general. |
| Nombres en el tablero de M3: «Abrir y cerrar caja» y «Configurar impuestos y facturación» | La caja se abre y se cierra (sin apertura no hay cobro) y la configuración incluye emisor y numeración, no solo el IVA. |
| `VACUNA_APLICADA` lo publica M1-010 | M1-010 crea las vacunas aplicadas; M1-009 solo las dispara al finalizar mediante su puerto de efectos. |
| S-M4-01 nunca lista lotes vencidos y sí lista los agotados al final | Permite registrar un hecho físico (el frasco estaba en la mano) con advertencia, sin aceptar vencidos. |
| Regla 9 de arquitectura: puertos de extensión con adaptador neutro | M2-001/M2-005, M2-002/M2-012, M3-002/M3-003, M3-010/M3-005, M3-011/M3-012 y M1-009 con M1-010 a M1-012: cada feature se implementa y prueba sola sin editar el código de otra. |
| M3-011 (caja) pasa a la fase 2 y M2-011 a la fase 3 | Cobrar y vender exigen caja abierta; M2-011 también cancela avisos (M2-016) y marca estancias (M2-012). |
| Rutas `/api` (operación) y `/admin` (configuración); consultas de apoyo con el prefijo del dueño (`/api/pacientes/...`, `/api/farmacia/...`) | Cada frontend llama solo a su backend y a M0; los clientes REST quedan en un solo lugar por módulo. |
| Urgencias siempre como cita inmediata de M2 | M1-009 quedó alineado con la regla del tablero de M2; la atención sin cita sigue siendo válida para controles directos. |
| Venta de mostrador factura en el mismo paso | Venta, factura y evento se guardan juntos; el adquiriente puede ser consumidor final u otra persona o empresa. |
| Diccionario alineado con los nombres finales de tablas y estados | Lo verifica la comprobación 13. |

## Lo que la herramienta no puede verificar (revisión humana)

- Validar con contabilidad los porcentajes de IVA por categoría de cada servicio y producto (el sistema los configura, no los decide).
- Confirmar con el proveedor tecnológico real el formato de envío y la fórmula exacta del CUFE antes de pasar de `PRUEBAS` a `PRODUCCION` (M3-013 usa un simulador).
- Revisar con la clínica los textos de consentimiento informado (M1-012) y de los correos de recordatorio (M2-017).
- Ajustar los objetivos de rendimiento (p95) con datos reales al final de la fase 3.
