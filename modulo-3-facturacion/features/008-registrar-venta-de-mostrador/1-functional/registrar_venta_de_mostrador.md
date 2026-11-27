# Especificación de funcionalidad: Registrar venta de mostrador

**Creado**: 2026-11-26  
**Feature**: M3-008 · **Módulo**: M3 · Facturación y Caja · **Fase global**: 2  
**Caso de uso del diagrama**: «Registrar venta de mostrador» · **Tipo**: Caso de uso con pantalla (lo usa una persona)  
**Actores**: Cajero  
**Pantalla**: Venta de mostrador  
**Depende de**: [M3-007 Consultar productos y existencias (M4)](../../007-consultar-productos-y-existencias-m4/1-functional/consultar_productos_y_existencias_m4.md), [M3-010 Facturar cuenta](../../010-facturar-cuenta/1-functional/facturar_cuenta.md), [M3-011 Abrir y cerrar caja](../../011-abrir-y-cerrar-caja/1-functional/abrir_y_cerrar_caja.md)  

## Resumen

El cajero vende productos sin receta (alimentos, accesorios, antiparasitarios de venta libre) con su caja abierta: toma precio, impuesto y existencia de M4, emite la factura en el mismo paso y envía el aviso de venta de mostrador para que M4 descuente. Enseguida registra el pago (M3-012). «include» M3-007.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - El cajero vende en mostrador (Prioridad: P1)

Como cajero, quiero vender productos de la tienda y facturarlos en un paso, para atender rápido al cliente.

**Por qué esta prioridad**: La tienda de mascotas es un ingreso diario que no pasa por consulta.

**Prueba independiente**: Se puede vender dos bolsas de alimento y ver la factura emitida y el aviso enviado a farmacia.

**Escenarios de aceptación**:

1. **Escenario**: Venta
   - **Dada** una caja abierta y alimento a 85.000 general con existencia 10
   - **Cuando** vende 2 bolsas a consumidor final
   - **Entonces** se emite la factura con IVA, se envía el aviso de venta de mostrador y la pantalla pasa al cobro

2. **Escenario**: Requiere receta
   - **Dado** un antibiótico que requiere receta
   - **Cuando** se intenta vender
   - **Entonces** se rechaza con el aviso «El producto que requiere receta: se entrega por Farmacia»

3. **Escenario**: Sin existencia
   - **Dado** M4 informa existencia 0
   - **Cuando** el cliente tiene el producto en la mano
   - **Entonces** se vende con advertencia; M4 genera la alerta

4. **Escenario**: Sin caja
   - **Dado** un cajero sin caja abierta
   - **Cuando** intenta vender
   - **Entonces** se rechaza con el aviso «El usuario no tiene una caja abierta en la sede»

5. **Escenario**: M4 caído
   - **Dado** M4 no responde
   - **Cuando** se intenta vender
   - **Entonces** responde «Farmacia no respondió a tiempo. Intente de nuevo en unos segundos» y no se registra nada

---

### Historia de usuario 2 - La factura sale a nombre de quien la pide (Prioridad: P2)

Como cajero, quiero facturar a nombre de una persona o empresa si el cliente lo pide, para que pueda soportar su compra.

**Por qué esta prioridad**: Muchas compras de tienda las hace una empresa (por ejemplo, un criadero).

**Prueba independiente**: Se puede vender a un adquiriente otro con NIT y ver sus datos en la factura.

**Escenarios de aceptación**:

1. **Escenario**: Con NIT
   - **Dado** un cliente empresa
   - **Cuando** se vende con adquiriente otro y su NIT
   - **Entonces** la factura sale a su nombre

2. **Escenario**: Datos incompletos
   - **Dado** adquiriente otro sin documento
   - **Cuando** se vende
   - **Entonces** se rechaza con el aviso «Faltan datos del adquiriente para la factura (documento, nombre o, con facturación electrónica, correo)»

---

### Casos límite

- Por defecto el adquiriente es consumidor final.
- Anular la factura de una venta (M3-014) no devuelve productos al inventario: si regresan, farmacia registra un ajuste (M4-005) con motivo devolución del cliente.
- Los productos no llevan recargo.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE permitir a cajero con caja abierta en la sede registrar una venta con al menos un producto y cantidades > 0 (máx. 2 decimales).
- **FR-002**: El sistema DEBE tomar de M4 (M3-007) precio base, categoría de impuesto, unidad, si requiere receta y existencia, y rechazar productos que requieren receta.
- **FR-003**: El sistema DEBE crear los cargos venta de mostrador, emitir la factura con el servicio de emisión de M3-010 y enviar el aviso de venta de mostrador, todo junto o nada.
- **FR-004**: El sistema DEBE aceptar como adquiriente consumidor final u otro con documento y nombre (y correo si hay facturación electrónica).
- **FR-005**: El sistema DEBE advertir, sin bloquear, cuando la existencia informada por M4 es insuficiente.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Venta de mostrador**: Venta de productos sin receta con su factura.

### Reglas de negocio

- **BR-001**: M3 nunca descuenta existencias: lo hace M4 con el aviso (regla 5).
- **BR-002**: Los productos que requieren receta solo salen por dispensación (M4-009).

### Integración con otros módulos

- **Avisa** a otros módulos (el aviso de venta de mostrador) cuando: El cajero registra una venta de mostrador (productos sin receta). Lo reciben M4-010 (Descontar productos vendidos).

## Requisitos no funcionales

- **NFR-001**: Atomicidad: venta, factura y aviso se guardan juntos o no se guarda nada.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las ventas envía un aviso de venta de mostrador.
- **SC-002**: El 0% de las ventas incluye productos con receta.
