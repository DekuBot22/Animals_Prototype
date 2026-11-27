# Especificación de funcionalidad: Liquidar estancia hospitalaria

**Creado**: 2026-11-26  
**Feature**: M3-005 · **Módulo**: M3 · Facturación y Caja · **Fase global**: 3  
**Caso de uso del diagrama**: «Liquidar estancia hospitalaria» · **Tipo**: Reacción a un aviso de otro módulo (sin pantalla)  
**Actores**: «módulo» M2 Agenda  
**Depende de**: [M3-004 Registrar cargos de la atención](../../004-registrar-cargos-de-la-atencion/1-functional/registrar_cargos_de_la_atencion.md)  

## Resumen

Al recibir el aviso de alta registrada, crea un cargo de estancia por cada tramo (cantidad = noches del tramo, precio = su tarifa congelada) y marca la hospitalización como liquidada, lo que libera para facturar también los cargos de sus evoluciones.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - La estancia se cobra al alta (Prioridad: P1)

Como cajero, quiero que al alta aparezca la estancia en la cuenta, para cobrar todo junto.

**Por qué esta prioridad**: La estancia y los medicamentos de la hospitalización se cobran al salir.

**Prueba independiente**: Se puede enviar el aviso de alta registrada de ejemplo y ver la estancia en la cuenta.

**Escenarios de aceptación**:

1. **Escenario**: Estancia
   - **Dados** dos noches en G-03 a 80.000
   - **Cuando** llega el alta
   - **Entonces** se crea un cargo de estancia de 2 × 80.000 y la hospitalización queda liquidada

2. **Escenario**: Con traslado
   - **Dada** una noche en G-03 a 80.000 y una en UCI-01 a 150.000
   - **Cuando** llega el alta
   - **Entonces** se crean dos cargos, uno por tramo

3. **Escenario**: Libera evoluciones
   - **Dados** tres cargos de evoluciones de esa hospitalización
   - **Cuando** llega el alta
   - **Entonces** ya se pueden facturar junto con la estancia

4. **Escenario**: Reenvío
   - **Dada** la misma hospitalización
   - **Cuando** llega otra vez
   - **Entonces** no se duplica nada

---

### Casos límite

- La estancia no lleva recargos.
- Las noches de un tramo comparten tarifa porque se congela al abrir el tramo (M2-012, M2-014).

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE atender cada aviso de alta registrada.
- **FR-002**: El sistema DEBE crear un cargo estancia por tramo con cantidad igual a sus noches, precio igual a su tarifa y su categoría de impuesto.
- **FR-003**: El sistema DEBE registrar la estancia como liquidada para habilitar la facturación de los cargos de la hospitalización.
- **FR-004**: El procesamiento DEBE ser idempotente por la hospitalización y por tramo.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Estancia liquidada**: Hospitalización con alta recibida.

### Reglas de negocio

- **BR-001**: Los cargos de una hospitalización no se facturan hasta que llega su alta (M3-010).

### Integración con otros módulos

- **Reacciona** al aviso de alta registrada, que envía M2-015 (Registrar alta hospitalaria).

## Requisitos no funcionales

- **NFR-001**: El aviso se procesa en menos de 5 s.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las altas deja sus cargos de estancia.
