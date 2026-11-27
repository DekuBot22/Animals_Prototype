# Especificación de funcionalidad: Abrir y cerrar caja

**Creado**: 2026-11-26  
**Feature**: M3-011 · **Módulo**: M3 · Facturación y Caja · **Fase global**: 2  
**Caso de uso del diagrama**: «Abrir y cerrar caja» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Cajero  
**Pantalla**: Mi caja  

## Resumen

El cajero abre su caja con una base de efectivo al iniciar el turno y la cierra contando el efectivo: el sistema calcula lo esperado (base + pagos en efectivo − devoluciones en efectivo), la diferencia y los totales por medio de pago. Sin caja abierta no se cobra ni se vende.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El cajero abre y cierra su caja (Prioridad: P1)

Como cajero, quiero abrir mi caja con una base y cerrarla con el conteo, para responder por el dinero de mi turno.

**Por qué esta prioridad**: El arqueo diario evita pérdidas y descuadres.

**Prueba independiente**: Se puede abrir caja, registrar un pago en efectivo y cerrar viendo la diferencia.

**Escenarios de aceptación**:

1. **Escenario**: Abrir
   - **Dado** un cajero sin caja abierta
   - **Cuando** abre con base 100.000
   - **Entonces** queda una sesión «Abierta» a su nombre en la sede

2. **Escenario**: Doble apertura
   - **Dada** una caja abierta
   - **Cuando** intenta abrir otra
   - **Entonces** se rechaza con el aviso «El usuario ya tiene una caja abierta»

3. **Escenario**: Cerrar
   - **Dado** base 100.000 y pagos en efectivo por 250.000
   - **Cuando** cuenta 345.000
   - **Entonces** esperado 350.000, diferencia −5.000, y la sesión queda «Cerrada»

4. **Escenario**: Cerrada
   - **Dada** una sesión cerrada
   - **Cuando** se intenta cerrar otra vez
   - **Entonces** se rechaza con el aviso «La sesión de caja ya está cerrada»

---

### Historia de usuario 2 - El administrador revisa los arqueos (Prioridad: P2)

Como administrador, quiero ver los cierres de caja con sus diferencias, para controlar el efectivo.

**Por qué esta prioridad**: Las diferencias repetidas deben investigarse.

**Prueba independiente**: Se puede consultar los cierres de una semana.

**Escenarios de aceptación**:

1. **Escenario**: Arqueos
   - **Dado** cierres de la semana
   - **Cuando** se consultan
   - **Entonces** se listan cajero, sede, base, esperado, contado, diferencia y totales por medio

---

### Casos límite

- Un cajero tiene como máximo una caja abierta; una sede puede tener varias cajas abiertas (varios cajeros).
- Una caja abierta de días anteriores se puede cerrar normalmente; la pantalla la resalta.
- Si las devoluciones en efectivo superan lo cobrado, el efectivo esperado puede quedar en negativo: se permite y el arqueo lo muestra tal cual.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE permitir a cajero abrir una sesión de caja en la sede activa con base >= 0, si no tiene otra abierta.
- **FR-002**: El sistema DEBE mostrar la sesión abierta con sus pagos y totales por medio.
- **FR-003**: El sistema DEBE cerrar la sesión del propio cajero con el efectivo contado y calcular esperado, diferencia y totales por medio.
- **FR-004**: El sistema DEBE permitir al administrador de clínica consultar las sesiones por fechas, sede y cajero.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Sesión de caja**: Turno de un cajero con base, pagos y arqueo.

### Reglas de negocio

- **BR-001**: Todo pago o devolución pertenece a la sesión abierta del cajero que lo registra.

## Requisitos no funcionales

- **NFR-001**: Concurrencia: un cajero no puede tener dos cajas abiertas aunque las abra desde dos pantallas a la vez.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las sesiones cerradas tiene su arqueo.
