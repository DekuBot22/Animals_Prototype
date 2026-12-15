// Feature M3-001
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  guardarEmisor,
  guardarTarifa,
  obtenerEmisor,
  obtenerNumeraciones,
  obtenerTarifas,
  registrarNumeracion,
  type Categoria,
  type Emisor,
  type Numeracion,
  type TipoDocumento,
} from '../../api/configuracion-fiscal';
import { ErrorApi, mensajeDe } from '../../api/http';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Card } from '../../components/ui/Card';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Notice } from '../../components/ui/Notice';
import styles from '../../components/ui/Pantalla.module.css';
import tabla from '../../components/ui/Tabla.module.css';
import { erroresPorCampo } from '../../lib/errores';
import { formatearFecha, zonaUsable } from '../../lib/fechas';

type Estado<T> =
  | { tipo: 'cargando' }
  | { tipo: 'error'; mensaje: string }
  | { tipo: 'listo'; datos: T };
type Consulta<T> = { estado: Estado<T>; recargar(): void };

function useConsulta<T>(obtener: () => Promise<T>): Consulta<T> {
  const [estado, setEstado] = useState<Estado<T>>({ tipo: 'cargando' });
  const [intento, setIntento] = useState(0);
  useEffect(() => {
    let activo = true;
    obtener().then(
      (datos) => {
        if (activo) setEstado({ tipo: 'listo', datos });
      },
      (error: unknown) => {
        if (activo) setEstado({ tipo: 'error', mensaje: mensajeDe(error) });
      },
    );
    return () => {
      activo = false;
    };
  }, [intento, obtener]);
  return {
    estado,
    recargar() {
      setEstado({ tipo: 'cargando' });
      setIntento((valor) => valor + 1);
    },
  };
}

function Contenido<T>({
  consulta,
  children,
}: {
  consulta: Consulta<T>;
  children(datos: T): ReactNode;
}) {
  const { estado, recargar } = consulta;
  if (estado.tipo === 'cargando') return <Cargando />;
  if (estado.tipo === 'error')
    return <ErrorDeCarga mensaje={estado.mensaje} onReintentar={recargar} />;
  return <>{children(estado.datos)}</>;
}

type Aviso =
  | { tipo: 'success'; mensaje: string }
  | { tipo: 'danger'; mensaje: string; campos: Record<string, string> };

function useEnvio() {
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  async function enviar(
    trabajo: () => Promise<unknown>,
    exito: string,
    alFallar?: (error: unknown) => void,
  ) {
    if (enviando) return;
    setEnviando(true);
    setAviso(null);
    try {
      await trabajo();
      setAviso({ tipo: 'success', mensaje: exito });
    } catch (error) {
      setAviso({
        tipo: 'danger',
        mensaje: mensajeDe(error),
        campos:
          error instanceof ErrorApi && error.codigoError === 'DATOS_INVALIDOS'
            ? erroresPorCampo(error)
            : {},
      });
      alFallar?.(error);
    } finally {
      setEnviando(false);
    }
  }
  return { enviando, aviso, campos: aviso?.tipo === 'danger' ? aviso.campos : {}, enviar };
}

function EstadoEnvio({ aviso }: { aviso: Aviso | null }) {
  return aviso && <Notice variant={aviso.tipo} title={aviso.mensaje} />;
}

function texto(datos: FormData, nombre: string): string {
  return String(datos.get(nombre) ?? '').trim();
}

const CAMPOS_EMISOR = [
  { nombre: 'razonSocial', etiqueta: 'Razón social', maxLength: 200 },
  { nombre: 'nit', etiqueta: 'NIT', inputMode: 'numeric', pattern: '[1-9][0-9]{0,14}' },
  {
    nombre: 'digitoVerificacion',
    etiqueta: 'Dígito de verificación',
    inputMode: 'numeric',
    pattern: '[0-9]',
  },
  { nombre: 'direccion', etiqueta: 'Dirección', maxLength: 250 },
  { nombre: 'ciudad', etiqueta: 'Ciudad', maxLength: 100 },
  { nombre: 'telefono', etiqueta: 'Teléfono', type: 'tel', maxLength: 40 },
  { nombre: 'email', etiqueta: 'Correo electrónico', type: 'email', maxLength: 254 },
] as const;

function EmisorCard({ consulta }: { consulta: Consulta<Emisor | null> }) {
  const { enviando, aviso, campos, enviar } = useEnvio();
  function guardar(evento: FormEvent<HTMLFormElement>, version?: number) {
    evento.preventDefault();
    const datos = new FormData(evento.currentTarget);
    const emisor: Emisor = {
      razonSocial: texto(datos, 'razonSocial'),
      nit: texto(datos, 'nit'),
      digitoVerificacion: texto(datos, 'digitoVerificacion'),
      direccion: texto(datos, 'direccion'),
      ciudad: texto(datos, 'ciudad'),
      telefono: texto(datos, 'telefono'),
      email: texto(datos, 'email'),
      responsableIva: datos.has('responsableIva'),
      facturacionElectronicaActiva: datos.has('facturacionElectronicaActiva'),
      ambiente: texto(datos, 'ambiente') as Emisor['ambiente'],
      version,
    };
    void enviar(
      async () => {
        await guardarEmisor(emisor);
        consulta.recargar();
      },
      'Datos del emisor guardados.',
      (error) => {
        if (error instanceof ErrorApi && error.esConflictoDeVersion) consulta.recargar();
      },
    );
  }
  return (
    <Card aria-labelledby="emisor-titulo" className={styles.formulario}>
      <h2 id="emisor-titulo" className={styles.subtitulo}>
        Emisor
      </h2>
      <EstadoEnvio aviso={aviso} />
      <Contenido consulta={consulta}>
        {(emisor) => (
          <>
            {emisor === null && <Vacio titulo="Aún no hay datos del emisor" />}
            <form
              key={emisor?.version ?? 'nuevo'}
              className={styles.formulario}
              onSubmit={(e) => guardar(e, emisor?.version)}
            >
              <fieldset className={styles.grupo} disabled={enviando}>
                <div className={styles.rejilla}>
                  {CAMPOS_EMISOR.map(({ nombre, etiqueta, ...control }) => (
                    <Campo key={nombre} etiqueta={etiqueta} obligatorio error={campos[nombre]}>
                      {(props) => (
                        <input
                          {...props}
                          {...control}
                          name={nombre}
                          defaultValue={emisor?.[nombre]}
                          required
                        />
                      )}
                    </Campo>
                  ))}
                  <Campo etiqueta="Ambiente" obligatorio error={campos.ambiente}>
                    {(props) => (
                      <select
                        {...props}
                        name="ambiente"
                        defaultValue={emisor?.ambiente ?? 'PRUEBAS'}
                      >
                        <option value="PRUEBAS">Pruebas</option>
                        <option value="PRODUCCION">Producción</option>
                      </select>
                    )}
                  </Campo>
                </div>
                <Campo etiqueta="Responsable de IVA" error={campos.responsableIva}>
                  {(props) => (
                    <div className={styles.opcion}>
                      <input
                        {...props}
                        name="responsableIva"
                        type="checkbox"
                        defaultChecked={emisor?.responsableIva}
                      />
                    </div>
                  )}
                </Campo>
                <Campo
                  etiqueta="Facturación electrónica activa"
                  error={campos.facturacionElectronicaActiva}
                >
                  {(props) => (
                    <div className={styles.opcion}>
                      <input
                        {...props}
                        name="facturacionElectronicaActiva"
                        type="checkbox"
                        defaultChecked={emisor?.facturacionElectronicaActiva}
                      />
                    </div>
                  )}
                </Campo>
              </fieldset>
              <div>
                <Button type="submit" disabled={enviando}>
                  Guardar emisor
                </Button>
              </div>
            </form>
          </>
        )}
      </Contenido>
    </Card>
  );
}

const CATEGORIAS = { GENERAL: 'General', REDUCIDA: 'Reducida' };
const DOCUMENTOS = { FACTURA: 'Factura', NOTA_CREDITO: 'Nota crédito' };

function fechaCalendario(fecha: string) {
  // Una fecha de vigencia ya representa el día calendario en la clínica.
  return formatearFecha(`${fecha}T00:00:00.000Z`, 'UTC');
}

function TarifasCard({ hoy }: { hoy: string }) {
  const consulta = useConsulta(obtenerTarifas);
  const { enviando, aviso, campos, enviar } = useEnvio();

  function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const datos = new FormData(formulario);
    void enviar(async () => {
      await guardarTarifa({
        categoria: texto(datos, 'categoria') as Categoria,
        porcentaje: texto(datos, 'porcentaje').replace(',', '.'),
        vigenteDesde: texto(datos, 'vigenteDesde'),
      });
      formulario.reset();
      consulta.recargar();
    }, 'Tarifa guardada.');
  }

  return (
    <Card aria-labelledby="tarifas-titulo" className={styles.formulario}>
      <h2 id="tarifas-titulo" className={styles.subtitulo}>
        Tarifas de IVA
      </h2>
      <EstadoEnvio aviso={aviso} />
      <Contenido consulta={consulta}>
        {(tarifas) =>
          tarifas.length === 0 ? (
            <Vacio titulo="Sin tarifas" />
          ) : (
            <div className={tabla.envoltura}>
              <table className={tabla.tabla} aria-label="Tarifas de IVA">
                <thead>
                  <tr>
                    <th>Categoría</th>
                    <th>Porcentaje</th>
                    <th>Vigente desde</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {tarifas.map(({ categoria, porcentaje, vigenteDesde }) => (
                    <tr key={`${categoria}-${vigenteDesde}`}>
                      <td>{CATEGORIAS[categoria]}</td>
                      <td>{porcentaje} %</td>
                      <td>{fechaCalendario(vigenteDesde)}</td>
                      <td>{vigenteDesde > hoy ? 'Programada' : 'Vigente'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
      </Contenido>
      <form className={styles.bloque} onSubmit={guardar}>
        <fieldset className={styles.grupo} disabled={enviando}>
          <div className={styles.rejilla}>
            <Campo etiqueta="Categoría" obligatorio error={campos.categoria}>
              {(props) => (
                <select {...props} name="categoria">
                  <option value="GENERAL">General</option>
                  <option value="REDUCIDA">Reducida</option>
                </select>
              )}
            </Campo>
            <Campo etiqueta="Porcentaje" obligatorio error={campos.porcentaje}>
              {(props) => (
                <input
                  {...props}
                  name="porcentaje"
                  inputMode="decimal"
                  placeholder="19.00"
                  required
                />
              )}
            </Campo>
            <Campo etiqueta="Vigente desde" obligatorio error={campos.vigenteDesde}>
              {(props) => (
                <input
                  {...props}
                  name="vigenteDesde"
                  type="date"
                  min={hoy}
                  defaultValue={hoy}
                  required
                />
              )}
            </Campo>
          </div>
        </fieldset>
        <div>
          <Button type="submit" disabled={enviando}>
            Programar tarifa
          </Button>
        </div>
      </form>
    </Card>
  );
}

function TablaNumeraciones({ numeraciones }: { numeraciones: Numeracion[] }) {
  return (
    <div className={tabla.envoltura}>
      <table className={tabla.tabla} aria-label="Numeraciones registradas">
        <thead>
          <tr>
            <th>Documento</th>
            <th>Prefijo</th>
            <th>Resolución</th>
            <th>Rango</th>
            <th>Vigencia</th>
            <th>Último número</th>
            <th>Clave técnica</th>
            <th>Estado</th>
          </tr>
        </thead>
        <tbody>
          {numeraciones.map((fila) => (
            <tr key={fila.resolucionId}>
              <td>{DOCUMENTOS[fila.tipoDocumento]}</td>
              <td>{fila.prefijo}</td>
              <td>
                {fila.numeroResolucion ?? '—'}
                {fila.fechaResolucion && (
                  <div className={tabla.secundario}>{fechaCalendario(fila.fechaResolucion)}</div>
                )}
              </td>
              <td>
                {fila.rangoDesde} a {fila.rangoHasta}
              </td>
              <td>
                {fila.vigenteDesde && <div>Desde {fechaCalendario(fila.vigenteDesde)}</div>}
                {fila.vigenteHasta && <div>Hasta {fechaCalendario(fila.vigenteHasta)}</div>}
                {!fila.vigenteDesde && !fila.vigenteHasta && '—'}
              </td>
              <td>{fila.ultimoNumero ?? 'Sin usar'}</td>
              <td>{fila.tieneClaveTecnica ? 'Registrada' : '—'}</td>
              <td>{fila.activa ? 'Activa' : 'Inactiva'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function NumeracionesCard({ hoy, electronica }: { hoy: string; electronica: boolean }) {
  const consulta = useConsulta(obtenerNumeraciones);
  const { enviando, aviso, campos, enviar } = useEnvio();
  const [tipo, setTipo] = useState<TipoDocumento>('FACTURA');
  const esFactura = tipo === 'FACTURA';

  function registrar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    const datos = new FormData(formulario);
    void enviar(async () => {
      await registrarNumeracion({
        tipoDocumento: tipo,
        prefijo: texto(datos, 'prefijo'),
        numeroResolucion: texto(datos, 'numeroResolucion') || undefined,
        fechaResolucion: texto(datos, 'fechaResolucion') || undefined,
        rangoDesde: Number(texto(datos, 'rangoDesde')),
        rangoHasta: Number(texto(datos, 'rangoHasta')),
        vigenteDesde: texto(datos, 'vigenteDesde') || undefined,
        vigenteHasta: texto(datos, 'vigenteHasta') || undefined,
        claveTecnica: String(datos.get('claveTecnica') ?? '') || undefined,
      });
      formulario.reset();
      consulta.recargar();
    }, 'Numeración registrada.');
  }

  return (
    <Card aria-labelledby="numeraciones-titulo" className={styles.formulario}>
      <h2 id="numeraciones-titulo" className={styles.subtitulo}>
        Numeraciones
      </h2>
      <EstadoEnvio aviso={aviso} />
      <Contenido consulta={consulta}>
        {(numeraciones) =>
          numeraciones.length === 0 ? (
            <Vacio titulo="Sin numeraciones registradas" />
          ) : (
            <TablaNumeraciones numeraciones={numeraciones} />
          )
        }
      </Contenido>
      <form className={styles.bloque} onSubmit={registrar}>
        <fieldset className={styles.grupo} disabled={enviando}>
          <div className={styles.rejilla}>
            <Campo etiqueta="Tipo de documento" obligatorio error={campos.tipoDocumento}>
              {(props) => (
                <select
                  {...props}
                  value={tipo}
                  onChange={(e) => setTipo(e.target.value as TipoDocumento)}
                >
                  <option value="FACTURA">Factura</option>
                  <option value="NOTA_CREDITO">Nota crédito</option>
                </select>
              )}
            </Campo>
            <Campo etiqueta="Prefijo" obligatorio error={campos.prefijo}>
              {(props) => (
                <input
                  {...props}
                  name="prefijo"
                  pattern="[A-Z]{1,4}"
                  maxLength={4}
                  placeholder={esFactura ? 'FE' : 'NC'}
                  required
                />
              )}
            </Campo>
            {esFactura && (
              <>
                <Campo etiqueta="Número de resolución" obligatorio error={campos.numeroResolucion}>
                  {(props) => (
                    <input
                      {...props}
                      name="numeroResolucion"
                      inputMode="numeric"
                      pattern="[0-9]{1,20}"
                      maxLength={20}
                      required
                    />
                  )}
                </Campo>
                <Campo etiqueta="Fecha de resolución" obligatorio error={campos.fechaResolucion}>
                  {(props) => <input {...props} name="fechaResolucion" type="date" required />}
                </Campo>
              </>
            )}
            <Campo etiqueta="Rango desde" obligatorio error={campos.rangoDesde}>
              {(props) => (
                <input
                  {...props}
                  name="rangoDesde"
                  type="number"
                  min={1}
                  max={Number.MAX_SAFE_INTEGER}
                  step={1}
                  required
                />
              )}
            </Campo>
            <Campo etiqueta="Rango hasta" obligatorio error={campos.rangoHasta}>
              {(props) => (
                <input
                  {...props}
                  name="rangoHasta"
                  type="number"
                  min={1}
                  max={Number.MAX_SAFE_INTEGER}
                  step={1}
                  required
                />
              )}
            </Campo>
            <Campo
              etiqueta="Inicio de vigencia"
              obligatorio={esFactura}
              error={campos.vigenteDesde}
            >
              {(props) => (
                <input {...props} name="vigenteDesde" type="date" max={hoy} required={esFactura} />
              )}
            </Campo>
            <Campo etiqueta="Fin de vigencia" obligatorio={esFactura} error={campos.vigenteHasta}>
              {(props) => (
                <input {...props} name="vigenteHasta" type="date" min={hoy} required={esFactura} />
              )}
            </Campo>
            {esFactura && (
              <Campo etiqueta="Clave técnica" obligatorio={electronica} error={campos.claveTecnica}>
                {(props) => (
                  <input
                    {...props}
                    name="claveTecnica"
                    type="password"
                    autoComplete="off"
                    required={electronica}
                  />
                )}
              </Campo>
            )}
          </div>
        </fieldset>
        <div>
          <Button type="submit" disabled={enviando}>
            Registrar numeración
          </Button>
        </div>
      </form>
    </Card>
  );
}

export function ConfigurarImpuestosYFacturacionPage() {
  const { sesion } = useAuth();
  const emisor = useConsulta(obtenerEmisor);
  const partes = new Intl.DateTimeFormat('en', {
    timeZone: zonaUsable(sesion?.zonaHoraria),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts();
  const { year, month, day } = Object.fromEntries(partes.map(({ type, value }) => [type, value]));
  const hoy = `${year}-${month}-${day}`;
  const electronica =
    emisor.estado.tipo === 'listo' && (emisor.estado.datos?.facturacionElectronicaActiva ?? false);

  return (
    <div className={styles.pagina}>
      <h1 className={styles.titulo}>Impuestos y facturación</h1>
      <EmisorCard consulta={emisor} />
      <TarifasCard hoy={hoy} />
      <NumeracionesCard hoy={hoy} electronica={electronica} />
    </div>
  );
}
