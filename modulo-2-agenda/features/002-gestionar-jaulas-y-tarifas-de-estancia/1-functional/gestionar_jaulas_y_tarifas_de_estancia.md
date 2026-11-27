# Especificación de funcionalidad: Gestionar jaulas y tarifas de estancia

**Creado**: 2026-11-26  
**Feature**: M2-002 · **Módulo**: M2 · Agenda y Hospitalización · **Fase global**: 1  
**Caso de uso del diagrama**: «Gestionar jaulas y tarifas de estancia» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Administrador de clínica  
**Pantalla**: Jaulas y tarifas  
**Depende de**: [M2-001 Gestionar horarios de veterinarios](../../001-gestionar-horarios-de-veterinarios/1-functional/gestionar_horarios_de_veterinarios.md)  

## Resumen

El administrador registra las jaulas de cada sede con su área (general, aislamiento o UCI), el tamaño máximo de paciente y la tarifa por noche con su categoría de impuesto. M2 es el dueño de este precio: se congela en cada tramo de la estancia y viaja en el aviso de alta registrada.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El administrador mantiene jaulas y tarifas (Prioridad: P1)

Como administrador de clínica, quiero registrar las jaulas con su tarifa por noche, para hospitalizar y cobrar la estancia correctamente.

**Por qué esta prioridad**: Sin jaulas no hay hospitalización; sin tarifa no hay cobro de estancia.

**Prueba independiente**: Se puede crear una jaula y usarla en un ingreso (M2-012).

**Escenarios de aceptación**:

1. **Escenario**: Crear jaula
   - **Dada** la sede A
   - **Cuando** crea G-01, área general, tamaño máximo grande, 80.000 por noche, general
   - **Entonces** queda «Activa» y disponible para ingresos

2. **Escenario**: Código repetido
   - **Dada** una jaula G-01 en la sede A
   - **Cuando** se crea otra G-01 en A
   - **Entonces** se rechaza con el aviso «Ya existe una jaula con ese código en la sede» (en la sede B sí se permite)

3. **Escenario**: Cambio de tarifa
   - **Dado** un paciente en G-01 desde ayer a 80.000
   - **Cuando** se cambia la tarifa a 90.000
   - **Entonces** queda en el historial; la estancia en curso conserva 80.000 en su tramo y los ingresos nuevos usan 90.000

---

### Historia de usuario 2 - El administrador saca jaulas de servicio (Prioridad: P2)

Como administrador, quiero poner una jaula fuera de servicio o archivarla, para que no se use mientras se repara o si ya no existe.

**Por qué esta prioridad**: Una jaula dañada no debe ofrecerse.

**Prueba independiente**: Se puede poner una jaula fuera de servicio y comprobar que no aparece para ingresos.

**Escenarios de aceptación**:

1. **Escenario**: Ocupada
   - **Dada** una jaula con paciente
   - **Cuando** se intenta poner fuera de servicio
   - **Entonces** se rechaza con el aviso «La jaula tiene un paciente»

2. **Escenario**: Fuera de servicio
   - **Dada** una jaula libre
   - **Cuando** se pone fuera de servicio
   - **Entonces** no se ofrece para ingresos ni traslados hasta reactivarla

3. **Escenario**: Reactivar
   - **Dada** una jaula fuera de servicio
   - **Cuando** se reactiva
   - **Entonces** queda «Activa» y vuelve a ofrecerse para ingresos y traslados

---

### Casos límite

- Una tarifa 0 es válida (por ejemplo, una jaula de cortesía).
- Reactivar es para una jaula fuera de servicio; una jaula archivada no vuelve a usarse y su historial se conserva.
- No se cambia el área ni el tamaño máximo de una jaula ocupada (la tarifa sí).
- El código de una jaula es único solo entre las jaulas no archivadas de la sede: si una jaula se archivó, se puede crear una nueva con el mismo código.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE permitir al administrador de clínica crear y editar jaulas con sede, código, área, tamaño máximo, tarifa por noche (>= 0, 2 decimales) y categoría de impuesto.
- **FR-002**: El sistema DEBE guardar en el historial cada cambio de tarifa o de categoría de impuesto.
- **FR-003**: El sistema DEBE permitir poner fuera de servicio y archivar jaulas que no estén ocupadas, y reactivar una jaula que esté fuera de servicio; una jaula archivada no se reactiva.
- **FR-004**: El sistema DEBE listar a veterinarios y administradores las jaulas de la sede con su ocupación, para ingresos y traslados.
- **FR-005**: La tarifa vigente DEBE congelarse en el tramo al ingresar o trasladar (M2-012, M2-014); cambiarla después no afecta tramos abiertos.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Jaula**: Lugar de hospitalización con área, tamaño máximo y tarifa por noche.
- **Historial de tarifa**: Auditoría de cambios de precio.

### Reglas de negocio

- **BR-001**: M2 es el único dueño de la tarifa de estancia.
- **BR-002**: Una jaula tiene como máximo un paciente.

## Requisitos no funcionales

- **NFR-001**: Los importes se manejan como decimales exactos.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de los cambios de tarifa queda en el historial.
- **SC-002**: El 0% de los tramos abiertos cambia de tarifa por una edición.
