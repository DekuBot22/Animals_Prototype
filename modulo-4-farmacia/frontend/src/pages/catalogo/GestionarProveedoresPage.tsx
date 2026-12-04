// Feature M4-001
// Pantalla «Proveedores» (/configuracion/proveedores): el administrador crea, edita, inactiva y
// reactiva proveedores. Un proveedor no se borra: inactivo deja de ofrecerse para entradas y
// órdenes nuevas y su historial se conserva.
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ErrorApi, mensajeDe } from '../../api/http';
import {
  editarProveedor,
  listarProveedores,
  type PaginaDeProveedores,
  type ProveedorApi,
} from '../../api/proveedores';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Card } from '../../components/ui/Card';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Modal } from '../../components/ui/Modal';
import { Notice } from '../../components/ui/Notice';
import pantalla from '../../components/ui/Pantalla.module.css';
import { Paginacion } from '../../components/ui/Paginacion';
import { Pill } from '../../components/ui/Pill';
import tabla from '../../components/ui/Tabla.module.css';
import { formatearFechaHora } from '../../lib/fechas';
import { FormularioDeProveedor } from './FormularioDeProveedor';
import styles from './GestionarProveedores.module.css';

const TAMANO_PAGINA = 20;

type Ventana =
  | { tipo: 'formulario'; proveedor: ProveedorApi | null }
  | { tipo: 'estado'; proveedor: ProveedorApi };

export function GestionarProveedoresPage() {
  const { sesion } = useAuth();
  const [datos, setDatos] = useState<PaginaDeProveedores | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');
  const [q, setQ] = useState('');
  const [estado, setEstado] = useState('');
  const [pagina, setPagina] = useState(1);
  const [ventana, setVentana] = useState<Ventana | null>(null);
  const [aviso, setAviso] = useState<{ tipo: 'success' | 'warning'; texto: string } | null>(null);
  const [errorAccion, setErrorAccion] = useState<string | null>(null);
  const [cambiando, setCambiando] = useState(false);

  const cargar = useCallback(async () => {
    setErrorCarga(null);
    try {
      setDatos(
        await listarProveedores({
          q,
          activo: estado === '' ? undefined : estado === 'activos',
          pagina,
          tamanoPagina: TAMANO_PAGINA,
        }),
      );
    } catch (causa) {
      setErrorCarga(mensajeDe(causa));
    }
  }, [q, estado, pagina]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  function buscar(evento: FormEvent) {
    evento.preventDefault();
    setPagina(1);
    setQ(busqueda.trim());
  }

  async function guardado(texto: string) {
    setVentana(null);
    setErrorAccion(null);
    setAviso({ tipo: 'success', texto });
    await cargar();
  }

  // Otra persona lo cambió: se muestra el aviso del servidor y se vuelve a leer.
  async function conflicto(texto: string) {
    setVentana(null);
    setAviso({ tipo: 'warning', texto });
    await cargar();
  }

  async function confirmarCambioDeEstado(p: ProveedorApi) {
    setCambiando(true);
    setErrorAccion(null);
    const activo = !p.activo;
    try {
      await editarProveedor(p.proveedorId, {
        nit: p.nit,
        digitoVerificacion: p.digitoVerificacion,
        razonSocial: p.razonSocial,
        contacto: p.contacto,
        email: p.email,
        telefono: p.telefono,
        direccion: p.direccion,
        ciudad: p.ciudad,
        diasEntrega: p.diasEntrega,
        activo,
        version: p.version,
      });
      await guardado(`Proveedor «${p.razonSocial}» ${activo ? 'reactivado' : 'inactivado'}.`);
    } catch (causa) {
      if (causa instanceof ErrorApi && (causa.esConflictoDeVersion || causa.status === 404)) {
        await conflicto(causa.message);
      } else {
        setVentana(null);
        setErrorAccion(mensajeDe(causa));
      }
    } finally {
      setCambiando(false);
    }
  }

  const hayFiltros = q !== '' || estado !== '';

  return (
    <div className={pantalla.pagina}>
      <div className={pantalla.cabecera}>
        <div>
          <h1 className={pantalla.titulo}>Proveedores</h1>
          <p className={tabla.secundario}>
            Empresas a las que la clínica compra medicamentos e insumos. El correo se usa para
            enviarles las órdenes de compra.
          </p>
        </div>
        <Button onClick={() => setVentana({ tipo: 'formulario', proveedor: null })}>
          Nuevo proveedor
        </Button>
      </div>

      {aviso && <Notice variant={aviso.tipo} title={aviso.texto} />}
      {errorAccion && (
        <Notice variant="danger" title="No se pudo completar la acción" description={errorAccion} />
      )}

      <form
        className={pantalla.filtros}
        onSubmit={buscar}
        role="search"
        aria-label="Filtros de proveedores"
      >
        <Campo etiqueta="Buscar por razón social, contacto o NIT">
          {(props) => (
            <input
              {...props}
              className="control"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
            />
          )}
        </Campo>
        <Campo etiqueta="Estado">
          {(props) => (
            <select
              {...props}
              className="control"
              value={estado}
              onChange={(e) => {
                setPagina(1);
                setEstado(e.target.value);
              }}
            >
              <option value="">Todos</option>
              <option value="activos">Activos</option>
              <option value="inactivos">Inactivos</option>
            </select>
          )}
        </Campo>
        <Button type="submit" variant="secondary">
          Buscar
        </Button>
      </form>

      {errorCarga ? (
        <ErrorDeCarga mensaje={errorCarga} onReintentar={() => void cargar()} />
      ) : !datos ? (
        <Cargando texto="Cargando proveedores…" />
      ) : datos.total === 0 ? (
        hayFiltros ? (
          <Vacio titulo="Ningún proveedor coincide" descripcion="Pruebe con otros filtros." />
        ) : (
          <Vacio
            titulo="Todavía no hay proveedores"
            descripcion="Registre el primer proveedor para poder recibir mercancía y enviarle órdenes de compra."
          />
        )
      ) : (
        <Card>
          <div className={tabla.envoltura}>
            <table className={tabla.tabla} aria-label="Proveedores">
              <thead>
                <tr>
                  <th scope="col">NIT</th>
                  <th scope="col">Razón social</th>
                  <th scope="col">Contacto</th>
                  <th scope="col">Correo</th>
                  <th scope="col">Teléfono</th>
                  <th scope="col">Ciudad</th>
                  <th scope="col">Entrega</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Actualizado</th>
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {datos.items.map((p) => (
                  <tr key={p.proveedorId} className={p.activo ? '' : tabla.inactiva}>
                    <td className={styles.nit}>{`${p.nit}-${p.digitoVerificacion}`}</td>
                    <td>{p.razonSocial}</td>
                    <td>{p.contacto ?? '—'}</td>
                    <td>{p.email ?? <span className={tabla.secundario}>Sin correo</span>}</td>
                    <td>{p.telefono ?? '—'}</td>
                    <td>{p.ciudad ?? '—'}</td>
                    <td>{p.diasEntrega === null ? '—' : `${p.diasEntrega} d`}</td>
                    <td>
                      <Pill
                        label={p.activo ? 'Activo' : 'Inactivo'}
                        variant={p.activo ? 'success' : 'neutral'}
                      />
                    </td>
                    <td>
                      {p.actualizadoEn
                        ? formatearFechaHora(p.actualizadoEn, sesion?.zonaHoraria)
                        : '—'}
                    </td>
                    <td>
                      <div className={styles.acciones}>
                        <Button
                          variant="secondary"
                          aria-label={`Editar ${p.razonSocial}`}
                          onClick={() => setVentana({ tipo: 'formulario', proveedor: p })}
                        >
                          Editar
                        </Button>
                        <Button
                          variant="secondary"
                          aria-label={`${p.activo ? 'Inactivar' : 'Reactivar'} ${p.razonSocial}`}
                          onClick={() => setVentana({ tipo: 'estado', proveedor: p })}
                        >
                          {p.activo ? 'Inactivar' : 'Reactivar'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Paginacion
            pagina={datos.pagina}
            tamanoPagina={datos.tamanoPagina}
            total={datos.total}
            onCambiar={setPagina}
          />
        </Card>
      )}

      {ventana?.tipo === 'formulario' && (
        <FormularioDeProveedor
          proveedor={ventana.proveedor}
          onCerrar={() => setVentana(null)}
          onGuardado={guardado}
          onConflicto={conflicto}
        />
      )}
      {ventana?.tipo === 'estado' && (
        <Modal
          titulo={`${ventana.proveedor.activo ? 'Inactivar' : 'Reactivar'} ${ventana.proveedor.razonSocial}`}
          descripcion={
            ventana.proveedor.activo
              ? 'Un proveedor inactivo no se ofrece para entradas ni órdenes de compra nuevas. Su historial se conserva y puede reactivarlo cuando quiera.'
              : 'El proveedor vuelve a ofrecerse para entradas y órdenes de compra nuevas.'
          }
          onCerrar={() => setVentana(null)}
          acciones={
            <>
              <Button variant="secondary" onClick={() => setVentana(null)}>
                Cancelar
              </Button>
              <Button
                disabled={cambiando}
                onClick={() => void confirmarCambioDeEstado(ventana.proveedor)}
              >
                {cambiando
                  ? 'Guardando…'
                  : ventana.proveedor.activo
                    ? 'Inactivar proveedor'
                    : 'Reactivar proveedor'}
              </Button>
            </>
          }
        />
      )}
    </div>
  );
}
