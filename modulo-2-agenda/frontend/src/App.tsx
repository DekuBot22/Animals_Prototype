// Feature BASE
// Feature M2-006
// Feature M2-005
// Feature M2-001
// Feature M2-002
// Feature M2-008
// Feature M2-009
import { ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth/AuthContext';
import { AppLayout } from './components/layout/AppLayout';
import { Notice } from './components/ui/Notice';
import {
  pantallasDe,
  puedeVer,
  puedeProgramarCitas,
  RUTA_AGENDA,
  RUTA_AGENDAR_CITA,
  RUTA_HORARIOS,
  RUTA_JAULAS,
  RUTA_RECEPCION,
  RUTA_SALA_ESPERA,
} from './lib/roles';
import { ConsultarAgendaPage } from './pages/citas/ConsultarAgendaPage';
import { AgendarCitaPage } from './pages/citas/AgendarCitaPage';
import { RegistrarLlegadaDelPacientePage } from './pages/citas/RegistrarLlegadaDelPacientePage';
import { ConsultarSalaDeEsperaPage } from './pages/citas/ConsultarSalaDeEsperaPage';
import { GestionarHorariosDeVeterinariosPage } from './pages/horarios/GestionarHorariosDeVeterinariosPage';
import { GestionarJaulasYTarifasDeEstanciaPage } from './pages/hospitalizacion/GestionarJaulasYTarifasDeEstanciaPage';
import { AccesoPage } from './pages/identidad/AccesoPage';

// Sin sesión todo lleva al acceso, que manda al usuario al inicio de sesión único de M0.
function RequiereSesion({ children }: { children: ReactNode }) {
  const { sesion } = useAuth();
  const location = useLocation();
  if (!sesion) {
    return <Navigate to="/acceso" replace state={{ desde: location.pathname + location.search }} />;
  }
  return <>{children}</>;
}

function Inicio() {
  const { sesion } = useAuth();
  const primera = sesion ? pantallasDe(sesion.roles)[0] : undefined;
  if (primera) return <Navigate to={primera.ruta} replace />;
  return <Notice variant="info" title="Sin pantallas en Agenda" />;
}

function Horarios() {
  const { sesion } = useAuth();
  return sesion && puedeVer(sesion.roles, RUTA_HORARIOS) ? (
    <GestionarHorariosDeVeterinariosPage key={sesion.clinicaId} />
  ) : (
    <Navigate to="/" replace />
  );
}

function Jaulas() {
  const { sesion } = useAuth();
  return sesion && puedeVer(sesion.roles, RUTA_JAULAS) ? (
    <GestionarJaulasYTarifasDeEstanciaPage key={sesion.clinicaId} />
  ) : (
    <Navigate to="/" replace />
  );
}

function AgendarCita() {
  const { sesion } = useAuth();
  if (!sesion || !puedeVer(sesion.roles, RUTA_AGENDAR_CITA)) return <Navigate to="/" replace />;
  const puedeProgramar = puedeProgramarCitas(sesion.roles);
  return (
    <AgendarCitaPage
      key={`${sesion.clinicaId}-${puedeProgramar}`}
      puedeProgramar={puedeProgramar}
      zona={sesion.zonaHoraria}
    />
  );
}

function Agenda() {
  const { sesion } = useAuth();
  if (!sesion || !puedeVer(sesion.roles, RUTA_AGENDA)) return <Navigate to="/" replace />;
  const puedeProgramar = puedeProgramarCitas(sesion.roles);
  const propia = !puedeProgramar && sesion.roles.includes('VETERINARIO');
  return (
    <ConsultarAgendaPage
      key={`${sesion.clinicaId}-${sesion.usuarioId}-${propia}-${sesion.zonaHoraria}`}
      zona={sesion.zonaHoraria}
      puedeProgramar={puedeProgramar}
      veterinarioPropio={
        propia ? { veterinarioId: sesion.usuarioId, nombre: sesion.nombre } : undefined
      }
    />
  );
}

function Recepcion() {
  const { sesion } = useAuth();
  if (!sesion || !puedeVer(sesion.roles, RUTA_RECEPCION)) return <Navigate to="/" replace />;
  return (
    <RegistrarLlegadaDelPacientePage
      key={`${sesion.clinicaId}-${sesion.usuarioId}-${sesion.zonaHoraria}`}
      zona={sesion.zonaHoraria}
    />
  );
}

function SalaEspera() {
  const { sesion } = useAuth();
  if (!sesion || !puedeVer(sesion.roles, RUTA_SALA_ESPERA)) return <Navigate to="/" replace />;
  const veterinarioId = sesion.roles.includes('VETERINARIO') ? sesion.usuarioId : undefined;
  return (
    <ConsultarSalaDeEsperaPage
      key={`${sesion.clinicaId}-${sesion.usuarioId}-${sesion.zonaHoraria}-${veterinarioId ?? ''}`}
      zona={sesion.zonaHoraria}
      veterinarioId={veterinarioId}
    />
  );
}

export function App() {
  return (
    <Routes>
      <Route path="/acceso" element={<AccesoPage />} />
      <Route
        element={
          <RequiereSesion>
            <AppLayout />
          </RequiereSesion>
        }
      >
        <Route path={RUTA_HORARIOS} element={<Horarios />} />
        <Route path={RUTA_JAULAS} element={<Jaulas />} />
        <Route path={RUTA_AGENDAR_CITA} element={<AgendarCita />} />
        <Route path={RUTA_AGENDA} element={<Agenda />} />
        <Route path={RUTA_RECEPCION} element={<Recepcion />} />
        <Route path={RUTA_SALA_ESPERA} element={<SalaEspera />} />
        <Route path="*" element={<Inicio />} />
      </Route>
    </Routes>
  );
}
