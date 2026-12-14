// Feature M0-001
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  cerrarSesionEnServidor,
  iniciarSesion as iniciarSesionRequest,
  obtenerYo,
} from '../api/auth';
import { configurarHttp, ErrorApi } from '../api/http';
import { cargarSesion, guardarSesion, Sesion, sesionDesdeToken } from './session';

interface AuthContextValue {
  sesion: Sesion | null;
  // Aviso para la pantalla de login (por ejemplo, "Su sesión venció").
  aviso: string | null;
  iniciarSesion(email: string, contrasena: string): Promise<Sesion>;
  // Vuelve a leer GET /auth/yo (tras cambiar la contraseña).
  refrescar(): Promise<Sesion | null>;
  cerrarSesion(): Promise<void>;
  limpiarAviso(): void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [sesion, setSesion] = useState<Sesion | null>(() => cargarSesion());
  const [aviso, setAviso] = useState<string | null>(null);
  const sesionRef = useRef<Sesion | null>(sesion);
  sesionRef.current = sesion;

  const aplicar = useCallback((siguiente: Sesion | null) => {
    sesionRef.current = siguiente;
    guardarSesion(siguiente);
    setSesion(siguiente);
  }, []);

  // El cliente HTTP lee la sesión actual y, ante NO_AUTENTICADO, la cierra y avisa.
  useLayoutEffect(() => {
    configurarHttp({
      obtenerToken: () => sesionRef.current?.token ?? null,
      alNoAutenticado: (error: ErrorApi) => {
        aplicar(null);
        setAviso(error.message);
      },
    });
  }, [aplicar]);

  const iniciarSesion = useCallback(
    async (email: string, contrasena: string) => {
      const respuesta = await iniciarSesionRequest(email.trim(), contrasena);
      let yo;
      try {
        yo = await obtenerYo(respuesta.tokenAcceso);
      } catch {
        // Si GET /auth/yo falla, la sesión se arma con lo que trae el login y el token.
      }
      const nueva = sesionDesdeToken(respuesta, yo);
      aplicar(nueva);
      setAviso(null);
      return nueva;
    },
    [aplicar],
  );

  const refrescar = useCallback(async () => {
    const actual = sesionRef.current;
    if (!actual) return null;
    const yo = await obtenerYo();
    const nueva: Sesion = {
      ...actual,
      nombre: yo.nombre,
      email: yo.email,
      clinicaId: yo.clinicaId ?? null,
      roles: yo.roles,
      sedes: yo.sedes,
      zonaHoraria: yo.zonaHoraria,
      debeCambiarContrasena: yo.debeCambiarContrasena,
    };
    aplicar(nueva);
    return nueva;
  }, [aplicar]);

  const cerrarSesion = useCallback(async () => {
    try {
      await cerrarSesionEnServidor();
    } catch {
      // Aunque el servidor no responda, la sesión local se cierra.
    }
    aplicar(null);
    setAviso(null);
  }, [aplicar]);

  const limpiarAviso = useCallback(() => setAviso(null), []);

  const valor = useMemo(
    () => ({ sesion, aviso, iniciarSesion, refrescar, cerrarSesion, limpiarAviso }),
    [sesion, aviso, iniciarSesion, refrescar, cerrarSesion, limpiarAviso],
  );
  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const contexto = useContext(AuthContext);
  if (!contexto) throw new Error('useAuth debe usarse dentro de <AuthProvider>.');
  return contexto;
}
