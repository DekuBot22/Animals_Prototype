# Especificación de funcionalidad: Registrar alta hospitalaria

**Creado**: 2026-11-26  
**Feature**: M2-015 · **Módulo**: M2 · Agenda y Hospitalización · **Fase global**: 3  
**Caso de uso del diagrama**: «Registrar alta hospitalaria» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Veterinario  
**Pantalla**: Alta hospitalaria  
**Depende de**: [M2-014 Trasladar de jaula](../../014-trasladar-de-jaula/1-functional/trasladar_de_jaula.md)  

## Resumen

El veterinario registra el alta: se calculan las noches por fecha local de la clínica, cada una con la tarifa congelada del tramo donde durmió el paciente, se libera la jaula y se envía el aviso de alta registrada para que M3 liquide la estancia.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El veterinario da de alta y la estancia se cobra (Prioridad: P1)

Como veterinario, quiero registrar el alta, para liberar la jaula y que caja cobre la estancia.

**Por qué esta prioridad**: Sin alta la estancia no se factura (M3-005).

**Prueba independiente**: Se puede dar de alta y comprobar que M3 recibe el aviso de alta registrada con sus noches.

**Escenarios de aceptación**:

1. **Escenario**: Alta
   - **Dado** ingreso el 2 de diciembre a las 00:20
   - **Cuando** se da de alta el 4 a las 11:00
   - **Entonces** se cobran las noches del 2 y del 3, la jaula queda libre y se envía el aviso de alta registrada

2. **Escenario**: Con traslado
   - **Dado** noche del 2 en G-03 (80.000) y traslado a UCI-01 (150.000) el 3 a las 10:00
   - **Cuando** se da de alta el 4
   - **Entonces** la noche del 2 vale 80.000 y la del 3 vale 150.000

3. **Escenario**: Mismo día
   - **Dado** ingreso y alta el mismo día
   - **Cuando** se da de alta
   - **Entonces** se cobra una noche

4. **Escenario**: Cerrada
   - **Dada** una estancia con alta
   - **Cuando** se intenta dar de alta otra vez
   - **Entonces** se rechaza con el aviso «La hospitalización ya tiene alta»

---

### Historia de usuario 2 - El veterinario revisa la liquidación antes del alta (Prioridad: P2)

Como veterinario, quiero ver las noches y tarifas antes de confirmar, para avisar al tutor.

**Por qué esta prioridad**: El tutor pregunta cuánto debe antes de llevarse a su mascota.

**Prueba independiente**: Se puede consultar la vista previa y compararla con el aviso al dar de alta.

**Escenarios de aceptación**:

1. **Escenario**: Vista previa
   - **Dada** una estancia de 3 noches
   - **Cuando** se pide la liquidación previa
   - **Entonces** se ven las 3 noches con su jaula y tarifa, sin impuestos (los calcula M3)

---

### Casos límite

- Las noches son cada fecha local desde la del ingreso hasta la anterior a la del alta; si ingreso y alta son el mismo día se cobra una noche.
- La tarifa de cada noche es la del tramo vigente al final de esa fecha (23:59:59, hora local de la clínica); en el caso del mismo día, la del tramo vigente al alta.
- Los medicamentos y procedimientos se cobran por las evoluciones (el aviso de atención finalizada con la hospitalización), no por el alta.
- El alta no se deshace.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE registrar el alta de una estancia «Activa» con motivo (mejoría, remisión, voluntaria, fallecimiento) e indicaciones.
- **FR-002**: El sistema DEBE calcular las noches con la zona horaria de la clínica y asignar a cada un tramo y la tarifa según las reglas de límites.
- **FR-003**: El sistema DEBE cerrar el tramo abierto, liberar la jaula y cerrar la estancia.
- **FR-004**: El sistema DEBE avisar a M3 del alta, con las noches y el tutor copiado al ingresar, solo si el alta quedó guardada.
- **FR-005**: El sistema DEBE ofrecer una vista previa de la liquidación sin efectos.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Alta**: Cierre de la estancia con motivo e indicaciones.
- **Noche cobrable**: Fecha, tramo, jaula y tarifa.

### Reglas de negocio

- **BR-001**: M2 entrega el precio base de la estancia; M3 suma impuestos y factura.

### Integración con otros módulos

- **Avisa** a otros módulos (el aviso de alta registrada) cuando: El veterinario registra el alta de una hospitalización. Lo reciben M3-005 (Liquidar estancia hospitalaria).

## Requisitos no funcionales

- **NFR-001**: Confiabilidad: el aviso a M3 sale si y solo si el alta quedó guardada.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las altas envía un aviso de alta registrada con al menos una noche.
- **SC-002**: El 100% de las noches lleva la tarifa del tramo donde durmió el paciente.
