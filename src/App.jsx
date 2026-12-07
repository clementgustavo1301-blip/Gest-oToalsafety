import React, { useCallback, useEffect, useState, Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import Sidebar from './components/Sidebar';
import MobileTopBar from './components/MobileTopBar';
import Dashboard from './pages/Dashboard';
import CalendarView from './pages/CalendarView';
import CompaniesPage from './pages/CompaniesPage';
import CompanyDetailsPage from './pages/CompanyDetailsPage';
import DeliverablesPage from './pages/DeliverablesPage';
import InventoryPage from './pages/InventoryPage';
import SettingsPage from './pages/SettingsPage';
import LoginPage from './pages/LoginPage';
import ConvocationsPage from './pages/ConvocationsPage';
import ContactsPage from './pages/ContactsPage';
import TeamPage from './pages/TeamPage';
import PublicCATPage from './pages/PublicCATPage';
import CATPage from './pages/CATPage';
import PublicTrainingEnrollmentPage from './pages/PublicTrainingEnrollmentPage';
import PublicTrainingSignPage from './pages/PublicTrainingSignPage';
import ProtectedRoute from './components/ProtectedRoute';
import ProfileSetup from './components/ProfileSetup';
import EnterTransition from './components/EnterTransition';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AIProvider } from './context/AIContext';
import { ThemeProvider } from './context/ThemeContext';
import { prefetchCoreData } from './services/storageService';

const AIAssistant = lazy(() => import('./pages/AIAssistant'));
const ScheduleGeneratorPage = lazy(() => import('./pages/ScheduleGeneratorPage'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));
const StorageManagementPage = lazy(() => import('./pages/StorageManagementPage'));
const ExamsBudgetPage = lazy(() => import('./pages/ExamsBudgetPage'));
const CertificatesPage = lazy(() => import('./pages/CertificatesPage'));
const TrainingCertificatesPage = lazy(() => import('./pages/TrainingCertificatesPage'));
const SstTvControlCenterPage = lazy(() => import('./pages/SstTvControlCenterPage'));
const IPASystem = lazy(() => import('./App.tsx'));
const IntegracaoPage = lazy(() => import('./integracao/IntegracaoPage.tsx'));
const TotalsafetyPage = lazy(() => import('./totalsafety/TotalsafetyPage.tsx'));
const NovidadesPage = lazy(() => import('./novidades/NovidadesPage.tsx'));
const PortalClientePage = lazy(() => import('./portal-cliente/PortalClientePage.tsx'));

// Novo componente para proteger o layout dependendo do perfil
const AppLayout = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const { activeLink } = useAuth();
  const openSidebar = useCallback(() => setIsSidebarOpen(true), []);
  const closeSidebar = useCallback(() => setIsSidebarOpen(false), []);

  useEffect(() => {
    if (activeLink) {
      prefetchCoreData();
    }
  }, [activeLink]);

  if (!activeLink) {
    return (
      <AIProvider>
        <EnterTransition />
        <ProfileSetup />
      </AIProvider>
    );
  }

  return (
    <AIProvider>
      <EnterTransition />
      <div className="app-layout app-layout-enter">
        <MobileTopBar onOpenSidebar={openSidebar} />
        <Sidebar isOpen={isSidebarOpen} onClose={closeSidebar} />
        <div 
          className={`sidebar-overlay ${isSidebarOpen ? 'open' : ''}`}
          onClick={closeSidebar}
        />
        <main className="main-content">
          <Suspense fallback={<div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>Carregando...</div>}>
          <Routes>
            <Route path="/" element={
              activeLink?.sector === 'Treinamento' ? <Navigate to="/training-certificates" replace /> : <Dashboard />
            } />
            <Route path="/calendar" element={
              <ProtectedRoute allowedSectors={['SST', 'Clínica', 'Administrativo', 'Diretoria', 'Admin', 'IPA']}>
                <CalendarView />
              </ProtectedRoute>
            } />
            <Route path="/companies" element={
              <ProtectedRoute allowedSectors={['SST', 'Clínica', 'Administrativo', 'Diretoria', 'Admin', 'IPA']}>
                <CompaniesPage />
              </ProtectedRoute>
            } />
            <Route path="/company/:companyId" element={
              <ProtectedRoute allowedSectors={['SST', 'Clínica', 'Administrativo', 'Diretoria', 'Admin', 'IPA']}>
                <CompanyDetailsPage />
              </ProtectedRoute>
            } />

            <Route path="/deliverables" element={
              <ProtectedRoute allowedSectors={['SST', 'Clínica', 'Administrativo', 'Diretoria', 'Admin', 'IPA']}>
                <DeliverablesPage />
              </ProtectedRoute>
            } />
            <Route path="/inventory" element={
              <ProtectedRoute allowedSectors={['SST', 'Diretoria', 'Admin']}>
                <InventoryPage />
              </ProtectedRoute>
            } />
            <Route path="/ai-assistant" element={
              <ProtectedRoute allowedSectors={['SST', 'Clínica', 'Administrativo', 'Diretoria', 'Admin', 'IPA']}>
                <AIAssistant />
              </ProtectedRoute>
            } />
            <Route path="/convocations" element={
              <ProtectedRoute allowedSectors={['Diretoria', 'Admin']}>
                <ConvocationsPage />
              </ProtectedRoute>
            } />
            <Route path="/contacts" element={
              <ProtectedRoute allowedSectors={['SST', 'Clínica', 'Administrativo', 'Diretoria', 'Admin', 'IPA']}>
                <ContactsPage />
              </ProtectedRoute>
            } />
            <Route path="/schedule-generator" element={
              <ProtectedRoute allowedSectors={['SST', 'Clínica', 'Administrativo', 'Diretoria', 'Admin', 'IPA']}>
                <ScheduleGeneratorPage />
              </ProtectedRoute>
            } />
            <Route path="/exams-budget" element={
              <ProtectedRoute allowedSectors={['Clínica', 'Diretoria']}>
                <ExamsBudgetPage />
              </ProtectedRoute>
            } />
            <Route path="/reports" element={
              <ProtectedRoute allowedSectors={['Diretoria', 'Admin']}>
                <ReportsPage />
              </ProtectedRoute>
            } />
            <Route path="/settings" element={
              <ProtectedRoute allowedSectors={['SST', 'Clínica', 'Administrativo', 'Diretoria', 'Admin', 'IPA']}>
                <SettingsPage />
              </ProtectedRoute>
            } />
            <Route path="/team" element={
              <ProtectedRoute allowedRoles={['Admin']}>
                <TeamPage />
              </ProtectedRoute>
            } />
            <Route path="/storage" element={
              <ProtectedRoute allowedRoles={['Admin']}>
                <StorageManagementPage />
              </ProtectedRoute>
            } />
            <Route path="/cat" element={
              <ProtectedRoute allowedSectors={['SST', 'Diretoria', 'Admin']}>
                <CATPage />
              </ProtectedRoute>
            } />
            <Route path="/certificates" element={
              activeLink?.sector === 'Treinamento' ? (
                <Navigate to="/training-certificates" replace />
              ) : (
                <ProtectedRoute allowedSectors={['SST', 'Diretoria', 'Admin']}>
                  <CertificatesPage />
                </ProtectedRoute>
              )
            } />
            <Route path="/training-certificates" element={
              (activeLink?.sector === 'Treinamento' || activeLink?.role === 'Admin' || activeLink?.sector === 'Diretoria' || activeLink?.sector === 'Admin') ? (
                <TrainingCertificatesPage />
              ) : (
                <Navigate to="/" replace />
              )
            } />
            <Route path="/ipa/*" element={
              <ProtectedRoute allowedSectors={['IPA']}>
                <IPASystem />
              </ProtectedRoute>
            } />
            <Route path="/integracao" element={
              <ProtectedRoute allowedSectors={['SST', 'Diretoria', 'Admin']}>
                <IntegracaoPage />
              </ProtectedRoute>
            } />
            {['/totalsafety', '/totalsafety/:totalsafetyId'].map((path) => (
              <Route key={path} path={path} element={
                <ProtectedRoute allowedSectors={['SST', 'Diretoria', 'Admin']}>
                  <TotalsafetyPage />
                </ProtectedRoute>
              } />
            ))}
            {/* novidades do sistema: qualquer setor logado (link na versão do rodapé do menu) */}
            <Route path="/novidades" element={
              <ProtectedRoute>
                <NovidadesPage />
              </ProtectedRoute>
            } />
            <Route path="/sst/tv" element={
              <ProtectedRoute allowedSectors={['SST', 'Diretoria', 'Admin', 'IPA']}>
                <SstTvControlCenterPage />
              </ProtectedRoute>
            } />
          </Routes>
          </Suspense>
        </main>
      </div>
    </AIProvider>
  );
};

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <Router>
          <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/cat-form" element={<PublicCATPage />} />
          <Route path="/inscricao" element={<PublicTrainingEnrollmentPage />} />
          <Route path="/inscricao/:turmaId" element={<PublicTrainingEnrollmentPage />} />
          <Route path="/inscricao-treinamento" element={<PublicTrainingEnrollmentPage />} />
          <Route path="/inscricao-treinamento/:turmaId" element={<PublicTrainingEnrollmentPage />} />
          <Route path="/assinar-turma" element={<PublicTrainingSignPage />} />
          <Route path="/assinar-turma/:turmaId" element={<PublicTrainingSignPage />} />
          {/* Portal do cliente: login próprio (e-mail e senha do acesso), não usa o login da equipe */}
          <Route path="/portal" element={
            <Suspense fallback={<div style={{ padding: '2rem', textAlign: 'center' }}>Carregando...</div>}>
              <PortalClientePage />
            </Suspense>
          } />

          {/* Rotas Protegidas */}
          <Route path="/*" element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          } />
          </Routes>
        </Router>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
