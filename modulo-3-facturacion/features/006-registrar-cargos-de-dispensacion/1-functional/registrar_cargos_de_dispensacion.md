# Especificación de funcionalidad: Registrar cargos de dispensación

**Creado**: 2026-11-26  
**Feature**: M3-006 · **Módulo**: M3 · Facturación y Caja · **Fase global**: 2  
**Caso de uso del diagrama**: «Registrar cargos de dispensación» · **Tipo**: Reacción a un aviso de otro módulo (sin pantalla)  
**Actores**: «módulo» M4 Farmacia  
**Depende de**: [M3-004 Registrar cargos de la atención](../../004-registrar-cargos-de-la-atencion/1-functional/registrar_cargos_de_la_atencion.md)  

## Resumen

Al recibir el aviso de productos dispensados, crea un cargo por cada producto entregado con el precio base que fijó M4 al dispensar, en la cuenta del tutor de la receta y la sede donde se entregó.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - Lo dispensado queda listo para cobrar (Prioridad: P1)

Como cajero, quiero que los medicamentos entregados por farmacia aparezcan en la cuenta del tutor, para cobrarlos.

**Por qué esta prioridad**: M4 entrega pero no factura (regla 5 de la plataforma).

**Prueba independiente**: Se puede enviar el aviso de productos dispensados de ejemplo y ver el cargo en la cuenta.

**Escenarios de aceptación**:

1. **Escenario**: Cargo
   - **Dado** 14 tabletas de amoxicilina a 1.200
   - **Cuando** llega el aviso
   - **Entonces** se crea un cargo producto de 14 × 1.200 en la cuenta del tutor

2. **Escenario**: Dispensación parcial
   - **Dadas** dos entregas de la misma receta
   - **Cuando** llegan dos avisos
   - **Entonces** se crean los cargos de cada una

3. **Escenario**: Reenvío
   - **Dado** el mismo aviso
   - **Cuando** llega otra vez
   - **Entonces** no se duplica nada

---

### Casos límite

- Los productos no llevan recargo.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE atender cada aviso de productos dispensados.
- **FR-002**: El sistema DEBE crear un cargo producto por línea con su precio base y su categoría de impuesto.
- **FR-003**: El procesamiento DEBE ser idempotente por línea.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Cargo de dispensación**: Producto entregado por farmacia.

### Reglas de negocio

- **BR-001**: El precio de los productos lo da M4.

### Integración con otros módulos

- **Reacciona** al aviso de productos dispensados, que envía M4-009 (Dispensar receta).

## Requisitos no funcionales

- **NFR-001**: El aviso se procesa en menos de 5 s.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las dispensaciones deja sus cargos.
