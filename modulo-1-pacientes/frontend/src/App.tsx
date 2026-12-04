// Feature BASE
// Feature M1-001
// Feature M1-002
// Feature M1-003
// Feature M1-009
// Feature M1-011
// Feature M1-012
// Feature M1-013
// Feature M1-015
import { ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth/AuthContext';
import { AppLayout } from './components/layout/AppLayout';
import { Notice } from './components/ui/Notice';
import {
  pantallasDe,
  puedeVer,
  puedeVerCarnetDeVacunacion,
  puedeVerHistoriaClinica,
} from './lib/roles';
import { ConfigurarEspeciesYEsquemasDeVacunasPage } from './pages/catalogos/ConfigurarEspeciesYEsquemasDeVacunasPage';
import { GestionarServiciosYPrecioBasePage } from './pages/catalogos/GestionarServiciosYPrecioBasePage';
import { AccesoPage } from './pages/identidad/AccesoPage';
import { GestionarTutoresPage } from './pages/registro/GestionarTutoresPage';
// Feature M1-004
import { GestionarMascotasPage } from './pages/registro/GestionarMascotasPage';
// Feature M1-009
import {
  AtencionClinicaEditor,
  RegistrarAtencionClinicaPage,
} from './pages/clinica/RegistrarAtencionClinicaPage';
// Feature M1-011
import { ConsentimientoParaImprimirPage } from './pages/clinica/ConsentimientoParaImprimir';
import { RecetaParaImprimirPage } from './pages/clinica/RecetaParaImprimir';
// Feature M1-013
import { ConsultarCarnetDeVacunacionPage } from './pages/clinica/ConsultarCarnetDeVacunacionPage';
import { ConsultarHistoriaClinicaPage } from './pages/clinica/ConsultarHistoriaClinicaPage';

// Sin sesión todo lleva al acceso, que manda al usuario al inicio de sesión único de M0.
function RequiereSesion({ children }: { children: ReactNode }) {
  const { sesion } = useAuth();
  const location = useLocation();
  if (!sesion) {
    return <Navigate to="/acceso" replace state={{ desde: location.pathname + location.search }} />;
  }
  return <>{children}</>;
}

function RequiereRol({ ruta, children }: { ruta: string; children: ReactNode }) {
  const { sesion } = useAuth();
  if (!sesion || !puedeVer(sesion.roles, ruta)) {
    return (
      <Notice
        variant="danger"
        title="Sin permiso"
        description="El rol de su sesión no permite abrir esta pantalla."
      />
    );
  }
  return <>{children}</>;
}

// Feature M1-013: la historia clínica no es un ítem del menú (lleva el id de la mascota); la abren
// el veterinario y el administrador de la clínica, no la recepción.
function RequiereRolDeHistoria({ children }: { children: ReactNode }) {
  const { sesion } = useAuth();
  if (!sesion || !puedeVerHistoriaClinica(sesion.roles)) {
    return (
      <Notice
        variant="danger"
        title="Sin permiso"
        description="El rol de su sesión no permite abrir esta pantalla."
      />
    );
  }
  return <>{children}</>;
}

// Feature M1-015: el carnet de vacunación no es un ítem del menú (lleva el id de la mascota); lo abren
// recepción, veterinario y administrador de la clínica.
function RequiereRolDeCarnet({ children }: { children: ReactNode }) {
  const { sesion } = useAuth();
  if (!sesion || !puedeVerCarnetDeVacunacion(sesion.roles)) {
    return (
      <Notice
        variant="danger"
        title="Sin permiso"
        description="El rol de su sesión no permite abrir esta pantalla."
      />
    );
  }
  return <>{children}</>;
}

function Inicio() {
  const { sesion } = useAuth();
  const primera = sesion ? pantallasDe(sesion.roles)[0] : undefined;
  if (primera) return <Navigate to={primera.ruta} replace />;
  return (
    <Notice
      variant="info"
      title="Sin pantallas en Pacientes"
      description="Su rol no tiene pantallas en M1 Pacientes por ahora. Use la aplicación de su módulo."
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
        <Route
          path="/configuracion/especies"
          element={
            <RequiereRol ruta="/configuracion/especies">
              <ConfigurarEspeciesYEsquemasDeVacunasPage />
            </RequiereRol>
          }
        />
        <Route
          path="/configuracion/servicios"
          element={
            <RequiereRol ruta="/configuracion/servicios">
              <GestionarServiciosYPrecioBasePage />
            </RequiereRol>
          }
        />
        <Route
          path="/tutores"
          element={
            <RequiereRol ruta="/tutores">
              <GestionarTutoresPage />
            </RequiereRol>
          }
        />
        {/* Feature M1-004 */}
        <Route
          path="/mascotas"
          element={
            <RequiereRol ruta="/mascotas">
              <GestionarMascotasPage />
            </RequiereRol>
          }
        />
        {/* Feature M1-009 */}
        <Route
          path="/atenciones"
          element={
            <RequiereRol ruta="/atenciones">
              <RegistrarAtencionClinicaPage />
            </RequiereRol>
          }
        />
        <Route
          path="/atenciones/:atencionId"
          element={
            <RequiereRol ruta="/atenciones">
              <AtencionClinicaEditor />
            </RequiereRol>
          }
        />
        {/* Feature M1-011: la hoja de la receta emitida (solo la ve quien puede abrir atenciones). */}
        <Route
          path="/recetas/:recetaId/imprimir"
          element={
            <RequiereRol ruta="/atenciones">
              <RecetaParaImprimirPage />
            </RequiereRol>
          }
        />
        {/* Feature M1-012: la hoja del consentimiento firmado (solo la ve quien puede abrir atenciones). */}
        <Route
          path="/consentimientos/:consentimientoId/imprimir"
          element={
            <RequiereRol ruta="/atenciones">
              <ConsentimientoParaImprimirPage />
            </RequiereRol>
          }
        />
        {/* Feature M1-013 */}
        <Route
          path="/mascotas/:mascotaId/historia"
          element={
            <RequiereRolDeHistoria>
              <ConsultarHistoriaClinicaPage />
            </RequiereRolDeHistoria>
          }
        />
        {/* Feature M1-015 */}
        <Route
          path="/mascotas/:mascotaId/carnet"
          element={
            <RequiereRolDeCarnet>
              <ConsultarCarnetDeVacunacionPage />
            </RequiereRolDeCarnet>
          }
        />
        <Route path="*" element={<Inicio />} />
      </Route>
    </Routes>
  );
}
