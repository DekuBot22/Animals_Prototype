# Especificación de funcionalidad: Configurar impuestos y facturación

**Creado**: 2026-11-26  
**Feature**: M3-001 · **Módulo**: M3 · Facturación y Caja · **Fase global**: 1  
**Caso de uso del diagrama**: «Configurar impuestos y facturación» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Administrador de clínica  
**Pantalla**: Impuestos y facturación  

## Resumen

El administrador registra los datos del emisor tal como figuran en el RUT, si es responsable de IVA, el porcentaje de cada categoría de impuesto con su fecha de vigencia y la numeración autorizada de facturas y notas crédito. M3 guarda estos datos porque no consulta a M0 (no está entre las llamadas permitidas) y porque son los que exige la factura.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El administrador configura el emisor y la numeración (Prioridad: P1)

Como administrador de clínica, quiero registrar los datos del emisor y la numeración autorizada, para poder facturar.

**Por qué esta prioridad**: Sin emisor ni numeración no se emite ninguna factura.

**Prueba independiente**: Se puede configurar el emisor y una numeración y luego emitir la primera factura con el primer número del rango.

**Escenarios de aceptación**:

1. **Escenario**: Emisor
   - **Dada** una clínica sin configuración
   - **Cuando** registra razón social, NIT con dígito de verificación, dirección y correo
   - **Entonces** queda guardado y listo para facturar

2. **Escenario**: NIT inválido
   - **Dado** un NIT con dígito de verificación incorrecto
   - **Cuando** se guarda
   - **Entonces** se rechaza con el aviso «El NIT o su dígito de verificación no son válidos»

3. **Escenario**: Numeración
   - **Dada** la resolución 18764000001 con prefijo FE del 1 al 5000
   - **Cuando** se registra
   - **Entonces** queda activa y la primera factura será FE-1

4. **Escenario**: Nueva numeración
   - **Dada** una numeración FE activa
   - **Cuando** se registra otra para facturas
   - **Entonces** la nueva queda activa y la anterior inactiva

---

### Historia de usuario 2 - El administrador define el IVA de cada categoría (Prioridad: P1)

Como administrador, quiero definir el porcentaje de IVA de las categorías general y reducida con su fecha de vigencia, para que las facturas liquiden el impuesto vigente.

**Por qué esta prioridad**: Los servicios, estancias y productos llegan con su categoría; el porcentaje lo pone M3.

**Prueba independiente**: Se puede programar un cambio de tarifa y comprobar que las facturas de ese día en adelante lo usan.

**Escenarios de aceptación**:

1. **Escenario**: Siembra
   - **Dada** una clínica que usa M3 por primera vez
   - **Cuando** abre la pantalla
   - **Entonces** encuentra general 19 % y reducida 5 %, editables

2. **Escenario**: Cambio programado
   - **Dado** general 19 %
   - **Cuando** registra 20 % desde el 1 de enero del año siguiente
   - **Entonces** las facturas emitidas desde esa fecha usan 20 % y las anteriores conservan 19 %

3. **Escenario**: No responsable
   - **Dada** una clínica no responsable de IVA
   - **Cuando** factura
   - **Entonces** todas las líneas se liquidan al 0 %

---

### Casos límite

- exento y excluido son siempre 0 % y no se configuran.
- Una tarifa nueva no puede empezar antes de hoy.
- Cambiar la configuración no altera facturas ya emitidas.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE permitir al administrador de clínica registrar y editar los datos del emisor (razón social, NIT y dígito de verificación, responsabilidad de IVA, dirección, ciudad, teléfono, correo, facturación electrónica activa y ambiente).
- **FR-002**: El sistema DEBE validar el dígito de verificación con el algoritmo de módulo 11 de la DIAN.
- **FR-003**: El sistema DEBE registrar tarifas de general y reducida (0 a 100 %) con fecha de vigencia desde hoy o futura, y sembrar 19 % y 5 % al primer uso.
- **FR-004**: El sistema DEBE registrar numeraciones de factura (prefijo, resolución, fecha, rango, vigencia, clave técnica) y de nota crédito (prefijo, rango), con una sola activa por tipo.
- **FR-005**: El sistema DEBE ofrecer a M3-010 la tarifa vigente de cada categoría para una fecha y el siguiente número de la numeración activa.
- **FR-006**: El sistema DEBE auditar cada cambio.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Configuración fiscal**: Datos del emisor y responsabilidad de IVA.
- **Tarifa de impuesto**: Porcentaje por categoría y vigencia.
- **Numeración**: Rango autorizado con su último número usado.

### Reglas de negocio

- **BR-001**: El porcentaje de impuesto se fija al emitir la factura, con la tarifa vigente en la fecha local de emisión.
- **BR-002**: M0 guarda los datos comerciales de la suscripción; los datos del emisor para facturar los guarda M3.

## Requisitos no funcionales

- **NFR-001**: Consistencia: el consecutivo no se repite ni se salta aunque dos cajeros emitan al mismo tiempo.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 0% de las facturas se emite sin emisor, numeración vigente y tarifas.
- **SC-002**: El 0% de los números de factura se repite o salta.
