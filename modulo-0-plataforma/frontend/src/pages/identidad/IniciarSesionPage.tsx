// Feature M0-001
// Pantalla «Inicio de sesión» (/login): correo y contraseña, cambio de contraseña obligatorio
// cuando la sesión lo pide y paso del inicio de sesión único (/auth/autorizar?volverA=…).
import { FormEvent, useEffect, useState } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { ErrorApi, mensajeDe } from '../../api/http';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { Campo } from '../../components/ui/Campo';
import { Cargando } from '../../components/ui/Estados';
import { Notice } from '../../components/ui/Notice';
import { erroresPorCampo } from '../../lib/errores';
import { continuarEnApp, intentoReciente, limpiarIntento, volverAValido } from '../../lib/sso';
import { esCorreoValido } from '../../lib/validaciones';
import { CambiarContrasenaForm } from './CambiarContrasenaForm';
import styles from './IniciarSesionPage.module.css';

export function IniciarSesionPage() {
  const { sesion, aviso, iniciarSesion, cerrarSesion, limpiarAviso } = useAuth();
  const location = useLocation();
  const [parametros] = useSearchParams();
  const volverAParametro = parametros.get('volverA');
  const volverA = volverAValido(volverAParametro);
  const volverAInvalido = volverAParametro !== null && volverA === null;

  const [email, setEmail] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [bucle, setBucle] = useState(false);

  const debeCambiar = sesion?.debeCambiarContrasena ?? false;
  const destino = (location.state as { desde?: string } | null)?.desde ?? '/';

  // Con sesión y volverA: paso del inicio de sesión único hacia la app que lo pidió.
  useEffect(() => {
    if (!sesion || debeCambiar || !volverA) return;
    if (intentoReciente(volverA)) {
      // M0 nos devolvió aquí: la sesión de navegador venció aunque el token siga vigente.
      limpiarIntento();
      setBucle(true);
      void cerrarSesion();
      return;
    }
    continuarEnApp(volverA);
  }, [sesion, debeCambiar, volverA, cerrarSesion]);

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    setError(null);
    const locales: Record<string, string> = {};
    if (!email.trim()) locales.email = 'Escriba su correo.';
    else if (!esCorreoValido(email)) locales.email = 'Escriba un correo válido.';
    if (!contrasena) locales.contrasena = 'Escriba su contraseña.';
    setErrores(locales);
    if (Object.keys(locales).length > 0) return;

    setEnviando(true);
    limpiarAviso();
    setBucle(false);
    try {
      await iniciarSesion(email, contrasena);
      setContrasena('');
    } catch (causa) {
      setErrores(erroresPorCampo(causa));
      setError(mensajeDe(causa, 'No se pudo iniciar sesión.'));
      if (causa instanceof ErrorApi && causa.codigoError === 'CREDENCIALES_INVALIDAS') {
        setContrasena('');
      }
    } finally {
      setEnviando(false);
    }
  }

  const marca = (
    <div className={styles.marca}>
      <span className={styles.logo} aria-hidden="true">
        V
      </span>
      <div>
        <p className={styles.marcaNombre}>Veterinaria SaaS</p>
        <p className={styles.marcaModulo}>M0 · Plataforma</p>
      </div>
    </div>
  );

  if (sesion && debeCambiar) {
    return (
      <div className={styles.fondo}>
        <div className={styles.tarjeta}>
          {marca}
          <h1 className={styles.subtitulo}>Cambio de contraseña</h1>
          <CambiarContrasenaForm obligatorio onCambiada={() => undefined} />
        </div>
      </div>
    );
  }

  if (sesion && volverA) {
    return (
      <div className={styles.fondo}>
        <div className={styles.tarjeta}>
          {marca}
          <Cargando texto="Entrando a la aplicación…" />
        </div>
      </div>
    );
  }

  if (sesion) return <Navigate to={destino} replace />;

  return (
    <div className={styles.fondo}>
      <form className={styles.tarjeta} onSubmit={enviar} noValidate>
        {marca}
        <h1 className={styles.subtitulo}>Iniciar sesión</h1>

        {aviso && <Notice variant="warning" title="Sesión cerrada" description={aviso} />}
        {bucle && (
          <Notice
            variant="warning"
            title="Vuelva a iniciar sesión"
            description="Su sesión de navegador venció. Escriba su correo y contraseña para continuar."
          />
        )}
        {volverAInvalido && (
          <Notice
            variant="warning"
            title="Dirección de retorno no válida"
            description="Se ignora la dirección de la aplicación de origen; al entrar verá las pantallas de la plataforma."
          />
        )}

        <Campo etiqueta="Correo" error={errores.email} obligatorio>
          {(props) => (
            <input
              {...props}
              className="control"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          )}
        </Campo>
        <Campo etiqueta="Contraseña" error={errores.contrasena} obligatorio>
          {(props) => (
            <input
              {...props}
              className="control"
              type="password"
              autoComplete="current-password"
              value={contrasena}
              onChange={(e) => setContrasena(e.target.value)}
            />
          )}
        </Campo>

        {error && <Notice variant="danger" title="No se pudo iniciar sesión" description={error} />}

        <Button type="submit" className={styles.enviar} disabled={enviando}>
          {enviando ? 'Ingresando…' : 'Ingresar'}
        </Button>
      </form>
    </div>
  );
}
