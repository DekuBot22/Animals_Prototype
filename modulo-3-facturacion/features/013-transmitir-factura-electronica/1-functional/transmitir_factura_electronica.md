# Especificación de funcionalidad: Transmitir factura electrónica

**Creado**: 2026-11-26  
**Feature**: M3-013 · **Módulo**: M3 · Facturación y Caja · **Fase global**: 3  
**Caso de uso del diagrama**: «Transmitir factura electrónica» · **Tipo**: Extensión «extend» de otro caso de uso (solo cuando se cumple su condición)  
**Extiende «extend» a**: [M3-010 Facturar cuenta](../../010-facturar-cuenta/1-functional/facturar_cuenta.md)  
**Actores**: Cajero, Administrador de clínica, «sistema externo» Proveedor de factura electrónica  
**Pantalla**: Factura · Estado DIAN  
**Depende de**: [M3-010 Facturar cuenta](../../010-facturar-cuenta/1-functional/facturar_cuenta.md)  

## Resumen

Extiende la emisión cuando la clínica tiene facturación electrónica activa: calcula el CUFE (o el CUDE de la nota crédito) y envía el documento al proveedor tecnológico en segundo plano, con reintentos; muestra el estado (pendiente, aceptada, rechazada o fallida) y, al quedar aceptada, envía la factura al correo del adquiriente.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 - La factura se valida con la DIAN (Prioridad: P1)

Como clínica, quiero que mis facturas se transmitan solas al proveedor tecnológico, para cumplir con la facturación electrónica.

**Por qué esta prioridad**: Es obligatorio para la mayoría de las clínicas en Colombia.

**Prueba independiente**: Se puede emitir una factura con el simulador del proveedor y verla «Aceptada» con su CUFE.

**Escenarios de aceptación**:

1. **Escenario**: Aceptada
   - **Dado** facturación electrónica activa en ambiente de pruebas
   - **Cuando** se emite una factura
   - **Entonces** queda «Pendiente» con su CUFE, el proceso la envía y pasa a «Aceptada»; se envía al correo del adquiriente

2. **Escenario**: Rechazada
   - **Dado** el proveedor rechaza por un dato del adquiriente
   - **Cuando** se transmite
   - **Entonces** queda «Rechazada» con el mensaje; se corrige anulando y refacturando (M3-014)

3. **Escenario**: Sin conexión
   - **Dado** el proveedor no responde
   - **Cuando** se transmite
   - **Entonces** tras el primer envío se reintenta hasta 5 veces con esperas de 1, 2, 4, 8 y 16 minutos, y si el quinto reintento falla queda «Fallida»

4. **Escenario**: Inactiva
   - **Dado** facturación electrónica inactiva
   - **Cuando** se emite una factura
   - **Entonces** no se crea ninguna transmisión y la factura muestra su estado DIAN como «No aplica»

---

### Historia de usuario 2 - El administrador reintenta transmisiones fallidas (Prioridad: P2)

Como administrador, quiero reintentar una transmisión fallida, para no dejar facturas sin validar.

**Por qué esta prioridad**: Una caída larga del proveedor no debe dejar facturas olvidadas.

**Prueba independiente**: Se puede reintentar una «Fallida» y verla «Aceptada».

**Escenarios de aceptación**:

1. **Escenario**: Reintento
   - **Dada** una transmisión «Fallida»
   - **Cuando** se reintenta
   - **Entonces** vuelve a «Pendiente» con los intentos en cero

2. **Escenario**: No permitido
   - **Dada** una transmisión «Aceptada»
   - **Cuando** se reintenta
   - **Entonces** se rechaza con el aviso «El documento no tiene una transmisión fallida que reintentar»

---

### Casos límite

- En local y en pruebas se usa un simulador del proveedor que acepta o rechaza según reglas configurables; el proveedor real queda para la fase 2 del módulo.
- El CUFE sigue la fórmula del anexo técnico de la DIAN (SHA-384 sobre número, fecha, hora, valores, impuestos, NIT del emisor, documento del adquiriente, clave técnica y ambiente).

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: Cuando la facturación electrónica está activa, el sistema DEBE crear junto con la emisión una transmisión «Pendiente» con el CUFE de la factura (o el CUDE de la nota crédito). Cuando está inactiva, no crea ninguna transmisión y la factura muestra su estado DIAN como «No aplica», valor que se calcula al consultar y no se guarda.
- **FR-002**: Un proceso cada minuto DEBE enviar las transmisiones pendientes al proveedor y registrar la respuesta.
- **FR-003**: El sistema DEBE enviar el documento una primera vez y, si falla la comunicación, reintentar hasta 5 veces con esperas crecientes de 1, 2, 4, 8 y 16 minutos; si el quinto reintento falla, la transmisión queda «Fallida».
- **FR-004**: El sistema DEBE copiar el estado y el CUFE en la factura o nota crédito y, al quedar «Aceptada», enviar la representación al correo del adquiriente.
- **FR-005**: El sistema DEBE permitir al administrador de clínica reintentar una transmisión «Fallida» y ver el panel de transmisiones.

### Entidades clave *(incluir si la funcionalidad maneja datos)*

- **Transmisión**: Envío de un documento al proveedor tecnológico con su estado y respuesta.

### Reglas de negocio

- **BR-001**: Una factura rechazada no se modifica: se anula con nota crédito y se refactura (M3-014).

## Requisitos no funcionales

- **NFR-001**: La emisión no espera al proveedor: la transmisión es asíncrona.
- **NFR-002**: Varias instancias no envían dos veces.

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: El 100% de las facturas con facturación electrónica activa queda con transmisión.
- **SC-002**: El 0% se transmite dos veces.
