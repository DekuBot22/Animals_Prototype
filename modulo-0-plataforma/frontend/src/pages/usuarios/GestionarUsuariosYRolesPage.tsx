// Feature M0-004
// Pantalla «Usuarios y roles» (/usuarios), solo ADMIN_CLINICA: crea y edita usuarios con roles y
// sedes, los activa o desactiva y restablece su contraseña.
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Sede, listarSedes } from '../../api/clinica';
import { ErrorApi, mensajeDe } from '../../api/http';
import { Pagina } from '../../api/clinicas';
import {
  cambiarEstadoUsuario,
  crearUsuario,
  editarUsuario,
  listarUsuarios,
  restablecerContrasena,
  UsuarioClinica,
} from '../../api/usuarios';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { ContrasenaTemporal } from '../../components/ui/ContrasenaTemporal';
import { Cargando, ErrorDeCarga, Vacio } from '../../components/ui/Estados';
import { Modal } from '../../components/ui/Modal';
import { Notice } from '../../components/ui/Notice';
import { Paginacion } from '../../components/ui/Paginacion';
import { Pill } from '../../components/ui/Pill';
import pantalla from '../../components/ui/Pantalla.module.css';
import tabla from '../../components/ui/Tabla.module.css';
import { erroresPorCampo } from '../../lib/errores';
import { formatearFechaHora } from '../../lib/fechas';
import { etiquetaRol, ROLES_DE_CLINICA } from '../../lib/roles';
import { aTextoOpcional, esCorreoValido } from '../../lib/validaciones';

const TAMANO = 20;

interface TemporalMostrada {
  titulo: string;
  correo: string;
  contrasena: string;
}

export function GestionarUsuariosYRolesPage() {
  const { sesion } = useAuth();
  const [q, setQ] = useState('');
  const [rol, setRol] = useState('');
  const [activo, setActivo] = useState('');
  const [filtro, setFiltro] = useState({ q: '', rol: '', activo: '', pagina: 1 });
  const [datos, setDatos] = useState<Pagina<UsuarioClinica> | null>(null);
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);
  const [version, setVersion] = useState(0);
  const [formulario, setFormulario] = useState<{ usuario: UsuarioClinica | null } | null>(null);
  const [aDesactivar, setADesactivar] = useState<UsuarioClinica | null>(null);
  const [aRestablecer, setARestablecer] = useState<UsuarioClinica | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [errorAccion, setErrorAccion] = useState<string | null>(null);
  const [temporal, setTemporal] = useState<TemporalMostrada | null>(null);

  const recargar = useCallback(() => setVersion((n) => n + 1), []);

  useEffect(() => {
    let vigente = true;
    setCargando(true);
    setError(null);
    Promise.all([listarUsuarios({ ...filtro, tamanoPagina: TAMANO }), listarSedes()])
      .then(([u, s]) => {
        if (!vigente) return;
        setDatos(u);
        setSedes(s.items);
      })
      .catch((e) => vigente && setError(mensajeDe(e)))
      .finally(() => vigente && setCargando(false));
    return () => {
      vigente = false;
    };
  }, [filtro, version]);

  const nombreSede = (id: string) =>
    sedes.find((s) => s.sedeId === id)?.nombre ?? 'Sede desconocida';

  async function accion(fn: () => Promise<void>) {
    setErrorAccion(null);
    setAviso(null);
    try {
      await fn();
    } catch (e) {
      setErrorAccion(mensajeDe(e));
    }
    // Aunque falle (p. ej. VERSION_EN_CONFLICTO) se recarga para mostrar lo vigente.
    recargar();
  }

  const alternar = (u: UsuarioClinica) =>
    accion(async () => {
      await cambiarEstadoUsuario(u.usuarioId, { activo: !u.activo, version: u.version });
      setAviso(u.activo ? 'Usuario desactivado.' : 'Usuario reactivado.');
    });

  const restablecer = (u: UsuarioClinica) =>
    accion(async () => {
      const r = await restablecerContrasena(u.usuarioId);
      setTemporal({
        titulo: 'Contraseña temporal restablecida',
        correo: u.email,
        contrasena: r.contrasenaTemporal,
      });
    });

  function buscar(e: FormEvent) {
    e.preventDefault();
    setFiltro({ q: q.trim(), rol, activo, pagina: 1 });
  }

  return (
    <div className={pantalla.pagina}>
      <div className={pantalla.cabecera}>
        <h1 className={pantalla.titulo}>Usuarios y roles</h1>
        <Button onClick={() => setFormulario({ usuario: null })}>Nuevo usuario</Button>
      </div>

      {temporal && (
        <>
          <ContrasenaTemporal {...temporal} />
          <div>
            <Button variant="secondary" onClick={() => setTemporal(null)}>
              Ya la copié, ocultar
            </Button>
          </div>
        </>
      )}
      {aviso && <Notice variant="success" title={aviso} />}
      {errorAccion && (
        <Notice
          variant="danger"
          title="No se pudo completar la operación"
          description={errorAccion}
        />
      )}

      <form className={pantalla.filtros} onSubmit={buscar} role="search">
        <Campo etiqueta="Buscar">
          {(p) => (
            <input
              {...p}
              className="control"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Nombre o correo"
            />
          )}
        </Campo>
        <Campo etiqueta="Rol">
          {(p) => (
            <select {...p} className="control" value={rol} onChange={(e) => setRol(e.target.value)}>
              <option value="">Todos</option>
              {ROLES_DE_CLINICA.map((r) => (
                <option key={r} value={r}>
                  {etiquetaRol(r)}
                </option>
              ))}
            </select>
          )}
        </Campo>
        <Campo etiqueta="Estado">
          {(p) => (
            <select
              {...p}
              className="control"
              value={activo}
              onChange={(e) => setActivo(e.target.value)}
            >
              <option value="">Todos</option>
              <option value="true">Activos</option>
              <option value="false">Inactivos</option>
            </select>
          )}
        </Campo>
        <Button type="submit" variant="secondary">
          Buscar
        </Button>
      </form>

      {cargando && <Cargando texto="Cargando usuarios…" />}
      {!cargando && error && <ErrorDeCarga mensaje={error} onReintentar={recargar} />}
      {!cargando && !error && datos && datos.items.length === 0 && (
        <Vacio
          titulo="No hay usuarios para mostrar"
          descripcion={
            filtro.q || filtro.rol || filtro.activo
              ? 'Ningún usuario coincide con la búsqueda.'
              : 'Cree el primer usuario de la clínica.'
          }
        />
      )}
      {!cargando && !error && datos && datos.items.length > 0 && (
        <>
          <div className={tabla.envoltura}>
            <table className={tabla.tabla}>
              <thead>
                <tr>
                  <th scope="col">Nombre</th>
                  <th scope="col">Roles</th>
                  <th scope="col">Sedes</th>
                  <th scope="col">Tarjeta profesional</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Última modificación</th>
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {datos.items.map((u) => (
                  <tr key={u.usuarioId} className={u.activo ? '' : tabla.inactiva}>
                    <td>
                      {u.nombre}
                      <p className={tabla.secundario}>{u.email}</p>
                    </td>
                    <td>{u.roles.map(etiquetaRol).join(', ')}</td>
                    <td>{u.sedes.map(nombreSede).join(', ')}</td>
                    <td>{u.tarjetaProfesional || '—'}</td>
                    <td>
                      <Pill
                        label={u.activo ? 'Activo' : 'Inactivo'}
                        variant={u.activo ? 'success' : 'neutral'}
                      />
                    </td>
                    <td>
                      {u.actualizadoEn
                        ? formatearFechaHora(u.actualizadoEn, sesion?.zonaHoraria)
                        : '—'}
                    </td>
                    <td>
                      <div className={tabla.acciones}>
                        <Button
                          variant="secondary"
                          aria-label={`Editar ${u.nombre}`}
                          onClick={() => setFormulario({ usuario: u })}
                        >
                          Editar
                        </Button>
                        {u.activo ? (
                          <Button
                            variant="secondary"
                            aria-label={`Desactivar ${u.nombre}`}
                            onClick={() => setADesactivar(u)}
                          >
                            Desactivar
                          </Button>
                        ) : (
                          <Button
                            variant="secondary"
                            aria-label={`Reactivar ${u.nombre}`}
                            onClick={() => void alternar(u)}
                          >
                            Reactivar
                          </Button>
                        )}
                        {u.activo && (
                          <Button
                            variant="secondary"
                            aria-label={`Restablecer contraseña de ${u.nombre}`}
                            onClick={() => setARestablecer(u)}
                          >
                            Restablecer contraseña
                          </Button>
                        )}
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
            onCambiar={(pagina) => setFiltro({ ...filtro, pagina })}
          />
        </>
      )}

      {formulario && (
        <FormularioUsuario
          usuario={formulario.usuario}
          sedes={sedes}
          onCerrar={() => setFormulario(null)}
          onGuardado={(mensaje, creada) => {
            setFormulario(null);
            setErrorAccion(null);
            setAviso(mensaje);
            if (creada) setTemporal(creada);
            recargar();
          }}
          onConflicto={(mensaje) => {
            setFormulario(null);
            setErrorAccion(mensaje);
            recargar();
          }}
        />
      )}
      {aDesactivar && (
        <Modal
          titulo={`Desactivar a ${aDesactivar.nombre}`}
          descripcion="Su siguiente inicio de sesión será rechazado. Las sesiones vigentes vencen solas en máximo 60 minutos."
          onCerrar={() => setADesactivar(null)}
          acciones={
            <>
              <Button variant="secondary" onClick={() => setADesactivar(null)}>
                Cancelar
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  const u = aDesactivar;
                  setADesactivar(null);
                  void alternar(u);
                }}
              >
                Desactivar usuario
              </Button>
            </>
          }
        />
      )}
      {aRestablecer && (
        <Modal
          titulo={`Restablecer contraseña de ${aRestablecer.nombre}`}
          descripcion="Se genera una contraseña temporal que se muestra una sola vez. La persona deberá cambiarla al entrar."
          onCerrar={() => setARestablecer(null)}
          acciones={
            <>
              <Button variant="secondary" onClick={() => setARestablecer(null)}>
                Cancelar
              </Button>
              <Button
                onClick={() => {
                  const u = aRestablecer;
                  setARestablecer(null);
                  void restablecer(u);
                }}
              >
                Restablecer contraseña
              </Button>
            </>
          }
        />
      )}
    </div>
  );
}

function FormularioUsuario({
  usuario,
  sedes,
  onCerrar,
  onGuardado,
  onConflicto,
}: {
  usuario: UsuarioClinica | null;
  sedes: Sede[];
  onCerrar(): void;
  onGuardado(mensaje: string, creada?: TemporalMostrada): void;
  onConflicto(mensaje: string): void;
}) {
  const [nombre, setNombre] = useState(usuario?.nombre ?? '');
  const [email, setEmail] = useState(usuario?.email ?? '');
  const [roles, setRoles] = useState<string[]>(usuario?.roles ?? []);
  const [sedesSel, setSedesSel] = useState<string[]>(usuario?.sedes ?? []);
  const [tarjeta, setTarjeta] = useState(usuario?.tarjetaProfesional ?? '');
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const esVeterinario = roles.includes('VETERINARIO');

  const alternar = (lista: string[], valor: string) =>
    lista.includes(valor) ? lista.filter((x) => x !== valor) : [...lista, valor];

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const l: Record<string, string> = {};
    if (!nombre.trim()) l.nombre = 'Escriba el nombre.';
    if (!usuario && !esCorreoValido(email)) l.email = 'Escriba un correo válido.';
    if (roles.length === 0) l.roles = 'Elija al menos un rol.';
    if (sedesSel.length === 0) l.sedes = 'Elija al menos una sede activa.';
    if (esVeterinario && !tarjeta.trim())
      l.tarjetaProfesional = 'Un veterinario necesita tarjeta profesional.';
    setErrores(l);
    if (Object.keys(l).length) return;

    const cuerpo = {
      nombre: nombre.trim(),
      roles,
      sedes: sedesSel,
      tarjetaProfesional: esVeterinario ? aTextoOpcional(tarjeta) : undefined,
    };
    setEnviando(true);
    try {
      if (usuario) {
        await editarUsuario(usuario.usuarioId, { ...cuerpo, version: usuario.version });
        onGuardado(
          'Usuario actualizado. Los cambios de roles y sedes aplican desde su siguiente sesión.',
        );
      } else {
        const r = await crearUsuario({ ...cuerpo, email: email.trim() });
        onGuardado('Usuario creado.', {
          titulo: 'Contraseña temporal del usuario nuevo',
          correo: email.trim(),
          contrasena: r.contrasenaTemporal,
        });
      }
    } catch (causa) {
      if (causa instanceof ErrorApi && causa.esConflictoDeVersion) {
        onConflicto(causa.message);
        return;
      }
      const porCampo = erroresPorCampo(causa);
      // EMAIL_DUPLICADO no trae `detalles`: se marca el campo del correo con el mensaje del backend.
      if (causa instanceof ErrorApi && causa.codigoError === 'EMAIL_DUPLICADO') {
        porCampo.email = causa.message;
      }
      setErrores(porCampo);
      setError(mensajeDe(causa));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal
      titulo={usuario ? `Editar a ${usuario.nombre}` : 'Nuevo usuario'}
      ancho="ancho"
      onCerrar={onCerrar}
    >
      <form className={pantalla.formulario} onSubmit={enviar} noValidate>
        <div className={pantalla.rejilla}>
          <Campo etiqueta="Nombre" error={errores.nombre} obligatorio>
            {(p) => (
              <input
                {...p}
                className="control"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
              />
            )}
          </Campo>
          <Campo
            etiqueta="Correo"
            error={errores.email}
            obligatorio
            ayuda={usuario ? 'El correo no se puede cambiar.' : undefined}
          >
            {(p) => (
              <input
                {...p}
                className="control"
                type="email"
                value={email}
                disabled={!!usuario}
                onChange={(e) => setEmail(e.target.value)}
              />
            )}
          </Campo>
        </div>
        <fieldset className={pantalla.grupo}>
          <legend>Roles *</legend>
          {ROLES_DE_CLINICA.map((r) => (
            <label key={r} className={pantalla.opcion}>
              <input
                type="checkbox"
                checked={roles.includes(r)}
                onChange={() => setRoles(alternar(roles, r))}
              />
              {etiquetaRol(r)}
            </label>
          ))}
          {errores.roles && (
            <p role="alert" style={{ color: 'var(--color-danger)', fontSize: 'var(--text-xs)' }}>
              {errores.roles}
            </p>
          )}
        </fieldset>
        {esVeterinario && (
          <Campo etiqueta="Tarjeta profesional" error={errores.tarjetaProfesional} obligatorio>
            {(p) => (
              <input
                {...p}
                className="control"
                value={tarjeta}
                onChange={(e) => setTarjeta(e.target.value)}
              />
            )}
          </Campo>
        )}
        <fieldset className={pantalla.grupo}>
          <legend>Sedes *</legend>
          {sedes.map((s) => {
            const marcada = sedesSel.includes(s.sedeId);
            return (
              <label key={s.sedeId} className={pantalla.opcion}>
                <input
                  type="checkbox"
                  checked={marcada}
                  disabled={!s.activa && !marcada}
                  onChange={() => setSedesSel(alternar(sedesSel, s.sedeId))}
                />
                {s.nombre}
                {s.activa ? '' : ' (inactiva)'}
              </label>
            );
          })}
          {errores.sedes && (
            <p role="alert" style={{ color: 'var(--color-danger)', fontSize: 'var(--text-xs)' }}>
              {errores.sedes}
            </p>
          )}
        </fieldset>
        {error && (
          <Notice variant="danger" title="No se pudo guardar el usuario" description={error} />
        )}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <Button variant="secondary" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={enviando}>
            {enviando ? 'Guardando…' : 'Guardar usuario'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
