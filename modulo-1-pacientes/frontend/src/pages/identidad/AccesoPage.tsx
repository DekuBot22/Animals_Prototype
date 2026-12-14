// Feature BASE
// Pantalla de acceso (/acceso): M1 no tiene login propio. Sin sesión, manda al usuario a M0
// (`/auth/autorizar?volverA=…`); M0 lo devuelve aquí con `?codigo=…`, que se canjea por el token de
// la app (inicio de sesión único). Si M0 devuelve al usuario sin código, un segundo intento seguido
// no redirige (evita el bucle) y se muestra el aviso.
import { useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { mensajeDe } from '../../api/http';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../components/ui/Button';
import { Cargando } from '../../components/ui/Estados';
import { Notice } from '../../components/ui/Notice';
import {
  codigoDeBusqueda,
  intentoReciente,
  irAIniciarSesion,
  limpiarIntento,
  recordarDestino,
  tomarDestino,
} from '../../lib/sso';
import styles from './AccesoPage.module.css';

type Estado = 'canjeando' | 'redirigiendo' | 'bucle' | 'error' | 'aviso';

export function AccesoPage() {
  const { sesion, aviso, iniciarConCodigo, limpiarAviso } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const codigo = codigoDeBusqueda(location.search);
  const desde = (location.state as { desde?: string } | null)?.desde;

  const [estado, setEstado] = useState<Estado>(() =>
    codigo ? 'canjeando' : aviso ? 'aviso' : 'redirigiendo',
  );
  const [error, setError] = useState<string | null>(null);
  // El código es de un solo uso: aunque el efecto corra dos veces (StrictMode), se canjea una vez.
  const iniciado = useRef(false);

  useEffect(() => {
    if (sesion || iniciado.current) return;
    if (codigo) {
      iniciado.current = true;
      iniciarConCodigo(codigo)
        .then(() => {
          limpiarIntento();
          navigate(tomarDestino(), { replace: true });
        })
        .catch((causa) => {
          setError(mensajeDe(causa, 'No se pudo iniciar sesión.'));
          setEstado('error');
        });
      return;
    }
    if (aviso) return;
    iniciado.current = true;
    if (desde) recordarDestino(desde);
    if (intentoReciente()) {
      // M0 nos devolvió sin código: no se vuelve a redirigir hasta que la persona lo pida.
      limpiarIntento();
      setEstado('bucle');
      return;
    }
    irAIniciarSesion();
  }, [sesion, codigo, aviso, desde, iniciarConCodigo, navigate]);

  if (sesion) return <Navigate to={desde ?? '/'} replace />;

  function reintentar() {
    limpiarAviso();
    limpiarIntento();
    setEstado('redirigiendo');
    irAIniciarSesion();
  }

  return (
    <div className={styles.fondo}>
      <div className={styles.tarjeta}>
        <div className={styles.marca}>
          <span className={styles.logo} aria-hidden="true">
            V
          </span>
          <div>
            <p className={styles.marcaNombre}>Veterinaria SaaS</p>
            <p className={styles.marcaModulo}>M1 · Pacientes e Historia Clínica</p>
          </div>
        </div>

        {estado === 'canjeando' && <Cargando texto="Iniciando su sesión…" />}
        {estado === 'redirigiendo' && !aviso && (
          <Cargando texto="Llevándolo al inicio de sesión…" />
        )}
        {(estado === 'aviso' || aviso) && estado !== 'error' && (
          <>
            <Notice variant="warning" title="Sesión cerrada" description={aviso ?? undefined} />
            <Button onClick={reintentar}>Iniciar sesión de nuevo</Button>
          </>
        )}
        {estado === 'bucle' && (
          <>
            <Notice
              variant="warning"
              title="No se pudo iniciar sesión"
              description="La plataforma no entregó el acceso a esta aplicación. Intente de nuevo; si se repite, avise al administrador."
            />
            <Button onClick={reintentar}>Intentar de nuevo</Button>
          </>
        )}
        {estado === 'error' && (
          <>
            <Notice
              variant="danger"
              title="No se pudo iniciar sesión"
              description={error ?? undefined}
            />
            <Button onClick={reintentar}>Iniciar sesión de nuevo</Button>
          </>
        )}
      </div>
    </div>
  );
}
