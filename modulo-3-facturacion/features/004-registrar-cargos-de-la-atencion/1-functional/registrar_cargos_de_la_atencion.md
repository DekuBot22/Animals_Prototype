# Especificación de funcionalidad: Registrar cargos de la atención

**Creado**: 2026-11-26  
**Feature**: M3-004 · **Módulo**: M3 · Facturación y Caja · **Fase global**: 2  
**Caso de uso del diagrama**: «Registrar cargos de la atención» · **Tipo**: Reacción a un aviso de otro módulo (sin pantalla)  
**Actores**: «módulo» M1 Pacientes  
**Depende de**: [M3-002 Configurar recargos](../../002-configurar-recargos/1-functional/configurar_recargos.md), [M3-003 Gestionar calendario de festivos](../../003-gestionar-calendario-de-festivos/1-functional/gestionar_calendario_de_festivos.md)  

## Resumen

Al recibir el aviso de atención finalizada, crea un cargo por cada servicio (con el recargo que corresponda a la hora local de inicio) y por cada insumo facturable, en la cuenta del tutor y la sede. Los cargos de una evolución quedan agrupados en su hospitalización.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - Lo que se atendió queda listo para cobrar (Prioridad: P1)

Como cajero, quiero que lo atendido aparezca solo en la cuenta del tutor, para cobrar sin digitar nada.

**Por qué esta prioridad**: Es la fuente principal de ingresos de la clínica.

**Prueba independiente**: Se puede enviar el aviso de atención finalizada de ejemplo y ver los cargos en la cuenta de Ana Pérez.

**Escenarios de aceptación**:

1. **Escenario**: Cargos
   - **Dada** una urgencia con un servicio de 95.000 y un insumo facturable de 18.000
   - **Cuando** llega el aviso
   - **Entonces** se crean dos cargos «Pendiente» en la cuenta del tutor en la sede de la atención

2. **Escenario**: Recargo
   - **Dado** recargo nocturno de 30 % desde las 19:00 para urgencia
   - **Cuando** la urgencia inició a las 22:55
   - **Entonces** el cargo del servicio lleva recargo de 28.500 y el del insumo no lleva

3. **Escenario**: Insumo no facturable
   - **Dado** un insumo con no facturable
   - **Cuando** llega el aviso
   - **Entonces** no se crea cargo para él

4. **Escenario**: Evolución
   - **Dada** una evolución con la hospitalización
   - **Cuando** llega el aviso
   - **Entonces** los cargos quedan ligados a la hospitalización

5. **Escenario**: Reenvío
   - **Dado** el mismo aviso
   - **Cuando** llega otra vez
   - **Entonces** no se duplica ningún cargo

---

### Casos límite

- El recargo se calcula con la hora de inicio de la atención en la zona horaria de la clínica que trae el aviso.
- Un aviso con datos inválidos va directo a revisión manual como «Rechazado».

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE atender cada aviso de atención finalizada.
- **FR-002**: El sistema DEBE crear un cargo servicio por cada servicio con precio base, cantidad, categoría de servicio, categoría de impuesto y el recargo de M3-002.
- **FR-003**: El sistema DEBE crear un cargo producto por cada insumo con facturable, sin recargo.
- **FR-004**: El sistema DEBE copiar tutor, mascota, sede, atención y la hospitalización en cada cargo.
- **FR-005**: El procesamiento DEBE ser idempotente por línea.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Cargo**: Línea cobrable con su precio congelado y su recargo.

### Reglas de negocio

- **BR-001**: M3 no cambia el precio base: solo suma el recargo y, al facturar, el impuesto.
- **BR-002**: El recargo aplica solo a servicios.

### Integración con otros módulos

- **Reacciona** al aviso de atención finalizada, que envía M1-009 (Registrar atención clínica).

## Requisitos no funcionales

- **NFR-001**: El aviso se procesa en menos de 5 s.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las atenciones finalizadas deja sus cargos.
- **SC-002**: El 0% de los reenvíos duplica cargos.
