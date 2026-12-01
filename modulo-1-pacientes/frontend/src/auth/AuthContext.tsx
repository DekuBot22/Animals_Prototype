// Feature BASE
// Sesión de la app. M1 no tiene login: la sesión nace del inicio de sesión único de M0 (canje del
// código de /auth/autorizar por el token de esta app) y se cierra también en M0.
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
  canjearCodigoDeAutorizacion,
  cerrarSesionEnServidor,
  obtenerYo,
  type DatosUsuario,
} from '../api/plataforma';
import { configurarHttp, ErrorApi } from '../api/http';
import { cargarSesion, guardarSesion, Sesion, sesionDesdeToken } from './session';

interface AuthContextValue {
  sesion: Sesion | null;
  // Aviso para la pantalla de acceso (por ejemplo, "Su sesión venció").
  aviso: string | null;
  // Canjea el código que M0 entregó por el token de la app y abre la sesión.
  iniciarConCodigo(codigo: string): Promise<Sesion>;
  // Cierra la sesión de la app y la sesión de navegador de M0.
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

  const iniciarConCodigo = useCallback(
    async (codigo: string) => {
      const respuesta = await canjearCodigoDeAutorizacion(codigo);
      let yo: DatosUsuario | undefined;
      try {
        yo = await obtenerYo(respuesta.tokenAcceso);
      } catch {
        // Si GET /auth/yo falla, la sesión se arma con lo que trae el canje y el token.
      }
      const nueva = sesionDesdeToken(respuesta, yo);
      aplicar(nueva);
      setAviso(null);
      return nueva;
    },
    [aplicar],
  );

  const cerrarSesion = useCallback(async () => {
    try {
      await cerrarSesionEnServidor();
    } catch {
      // Aunque M0 no responda, la sesión local se cierra.
    }
    aplicar(null);
    setAviso(null);
  }, [aplicar]);

  const limpiarAviso = useCallback(() => setAviso(null), []);

  const valor = useMemo(
    () => ({ sesion, aviso, iniciarConCodigo, cerrarSesion, limpiarAviso }),
    [sesion, aviso, iniciarConCodigo, cerrarSesion, limpiarAviso],
  );
  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const contexto = useContext(AuthContext);
  if (!contexto) throw new Error('useAuth debe usarse dentro de <AuthProvider>.');
  return contexto;
}
