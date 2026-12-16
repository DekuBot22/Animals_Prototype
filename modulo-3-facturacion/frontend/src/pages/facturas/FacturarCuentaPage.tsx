// Feature M3-010
import { useState } from 'react';
import { useSedeActiva } from '../../auth/sedeActiva';
import { Notice } from '../../components/ui/Notice';
import styles from '../../components/ui/Pantalla.module.css';
import { Button } from '../../components/ui/Button';
import { CuentaAbierta } from './CuentaAbierta';
import { CuentasLista } from './CuentasLista';
import { FacturasEmitidas } from './FacturasEmitidas';
import { VistaFactura } from './VistaFactura';

type Pestana = 'cuentas' | 'facturas';
type Abierto =
  | { tipo: 'cuenta'; tutorId: string }
  | { tipo: 'factura'; facturaId: string; aviso?: string }
  | null;

export function FacturarCuentaPage() {
  const sedeId = useSedeActiva();
  if (!sedeId)
    return <Notice variant="warning" title="Seleccione una sede para consultar las cuentas." />;
  return <CuentasDeSede key={sedeId} />;
}

function CuentasDeSede() {
  const [pestana, setPestana] = useState<Pestana>('cuentas');
  const [abierto, setAbierto] = useState<Abierto>(null);
  // Tras emitir, «Volver» regresa a la lista de cuentas; al abrir una ya emitida, a las facturas.
  const [origen, setOrigen] = useState<Pestana>('cuentas');

  function cerrar() {
    setAbierto(null);
    setPestana(origen);
  }

  return (
    <div className={styles.pagina}>
      <h1 className={`${styles.titulo} no-imprimir`}>Cuentas por facturar</h1>
      {abierto?.tipo === 'cuenta' ? (
        <CuentaAbierta
          key={abierto.tutorId}
          tutorId={abierto.tutorId}
          onVolver={() => setAbierto(null)}
          onEmitida={(facturaId, numero) => {
            setOrigen('cuentas');
            setAbierto({ tipo: 'factura', facturaId, aviso: `Factura ${numero} emitida.` });
          }}
        />
      ) : abierto?.tipo === 'factura' ? (
        <VistaFactura
          key={abierto.facturaId}
          facturaId={abierto.facturaId}
          aviso={abierto.aviso}
          onVolver={cerrar}
        />
      ) : (
        <>
          <div className={styles.filtros} role="tablist" aria-label="Secciones">
            {(
              [
                ['cuentas', 'Cuentas por facturar'],
                ['facturas', 'Facturas emitidas'],
              ] as const
            ).map(([valor, texto]) => (
              <Button
                key={valor}
                role="tab"
                aria-selected={pestana === valor}
                variant={pestana === valor ? 'primary' : 'secondary'}
                onClick={() => setPestana(valor)}
              >
                {texto}
              </Button>
            ))}
          </div>
          {pestana === 'cuentas' ? (
            <CuentasLista
              onAbrir={(tutorId) => {
                setOrigen('cuentas');
                setAbierto({ tipo: 'cuenta', tutorId });
              }}
            />
          ) : (
            <FacturasEmitidas
              onAbrir={(facturaId) => {
                setOrigen('facturas');
                setAbierto({ tipo: 'factura', facturaId });
              }}
            />
          )}
        </>
      )}
    </div>
  );
}
