import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router';
import { AspirationPage } from '@/features/aspiration/aspiration-page';
import { AspirationsPage } from '@/features/aspiration/aspirations-page';
import { CommunitiesPage } from '@/features/community/communities-page';
import { CommunityEventPage, CommunityPage } from '@/features/community/community-page';
import { CompetitionPage } from '@/features/competition/competition-page';
import { InternalEventPage } from '@/features/internal-event/internal-event-page';
import { InternalEventCheckInPage } from '@/features/internal-event/internal-events-page';
import { MerchPage } from '@/features/merch/merch-page';
import { MerchReportPage } from '@/features/merch/merch-report-page';
import { ProductPage } from '@/features/merch/product-page';
import { CompetitionsPage } from '@/features/competition/competitions-page';
import { DesignRequestPage, DesignRequestsPage } from '@/features/design/design-pages';
import { PublicationsPage } from '@/features/design/publication-pages';
import { PersonaliaPage } from '@/features/personalia/personalia-page';
import { RatingPage } from '@/features/personalia/rating-page';
import { ReportsPage } from '@/features/personalia/reports-page';
import { MyReportPage } from '@/features/personalia/my-report-page';
import { AuditPage } from '@/features/audit/audit-page';
import { DonationsPage } from '@/features/donation/donations-page';
import { DrivePage } from '@/features/donation/drive-page';
import { ProgramPage } from '@/features/program/program-page';
import { SessionCheckInPage } from '@/features/program/programs-page';
import { KegiatanPage } from '@/features/kegiatan/kegiatan-page';
import { RelationsPage } from '@/features/relations/relations-page';
import { HomePage } from '@/features/dashboard/home-page';
import { AuthProvider } from '@/features/auth/auth-provider';
import { LoginPage } from '@/features/auth/login-page';
import { ForgotPasswordPage, ResetPasswordPage } from '@/features/auth/password-reset-pages';
import { RegisterPage } from '@/features/auth/register-page';
import { GuestOnly, RequireAdmin, RequireAuth } from '@/features/auth/route-guards';
import { AccountsPage } from '@/features/org/accounts-page';
import { VerificationsPage } from '@/features/verification/verifications-page';
import { AnggotaPage } from '@/features/org/anggota-page';
import {
  BiroOverviewPage,
  DepartmentOverviewPage,
  KesekjenanOverviewPage,
} from '@/features/org/overview-pages';
import { StrukturPage } from '@/features/org/struktur-page';
import { ProkerCreatePage } from '@/features/proker/proker-create-page';
import { DocumentPage } from '@/features/document/document-page';
import { DocumentSearchPage } from '@/features/document/document-search-page';
import { ArchivePage } from '@/features/search/archive-page';
import { CalendarPage } from '@/features/calendar/calendar-page';
import { TrackerPage } from '@/features/document/tracker-page';
import { ProkerDetailPage } from '@/features/proker/proker-detail-page';
import { MyTasksPage } from '@/features/task/my-tasks-page';
import { ProfilePage } from '@/features/profile/profile-page';
import { CheckInPage } from '@/features/meeting/check-in-page';
import { MeetingCreatePage } from '@/features/meeting/meeting-create-page';
import { MeetingListPage } from '@/features/meeting/meeting-list-page';
import { MeetingPage } from '@/features/meeting/meeting-page';
import { ProkerListPage } from '@/features/proker/proker-list-page';
import { AppShell } from '@/components/app-shell';
import './index.css';

const queryClient = new QueryClient();
const router = createBrowserRouter([
  // US-1.6: open with or without a session, so a reset link from the email always works.
  { path: '/lupa-password', element: <ForgotPasswordPage /> },
  { path: '/reset-password', element: <ResetPasswordPage /> },
  {
    element: <GuestOnly />,
    children: [
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
    ],
  },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppShell />,
        children: [
          { path: '/', element: <HomePage /> },
          { path: '/proker', element: <ProkerListPage /> },
          { path: '/proker/baru', element: <ProkerCreatePage /> },
          { path: '/proker/:id', element: <ProkerDetailPage /> },
          { path: '/dokumen', element: <DocumentSearchPage /> },
          { path: '/dokumen/:id', element: <DocumentPage /> },
          { path: '/tracker', element: <TrackerPage /> },
          { path: '/arsip', element: <ArchivePage /> },
          { path: '/kalender', element: <CalendarPage /> },
          { path: '/tugas', element: <MyTasksPage /> },
          { path: '/profil', element: <ProfilePage /> },
          { path: '/aspirasi', element: <AspirationsPage /> },
          { path: '/aspirasi/:id', element: <AspirationPage /> },
          { path: '/relasi', element: <RelationsPage /> },
          { path: '/desain', element: <DesignRequestsPage /> },
          { path: '/desain/:id', element: <DesignRequestPage /> },
          { path: '/publikasi', element: <PublicationsPage /> },
          { path: '/personalia', element: <PersonaliaPage /> },
          { path: '/penilaian', element: <RatingPage /> },
          { path: '/laporan-gdpf', element: <ReportsPage /> },
          { path: '/laporanku', element: <MyReportPage /> },
          { path: '/audit', element: <AuditPage /> },
          { path: '/donasi', element: <DonationsPage /> },
          { path: '/donasi/:id', element: <DrivePage /> },
          { path: '/kegiatan', element: <KegiatanPage kind="all" /> },
          { path: '/kegiatan/program', element: <KegiatanPage kind="program" /> },
          { path: '/kegiatan/acara', element: <KegiatanPage kind="acara" /> },
          // Old list URLs, still used by the home cards and the detail pages' back links.
          { path: '/program', element: <Navigate to="/kegiatan/program" replace /> },
          { path: '/program/:id', element: <ProgramPage /> },
          { path: '/program/sesi/:id/hadir', element: <SessionCheckInPage /> },
          { path: '/lomba', element: <CompetitionsPage /> },
          { path: '/lomba/:id', element: <CompetitionPage /> },
          { path: '/komunitas', element: <CommunitiesPage /> },
          { path: '/komunitas/:id', element: <CommunityPage /> },
          { path: '/komunitas/acara/:id', element: <CommunityEventPage /> },
          { path: '/acara', element: <Navigate to="/kegiatan/acara" replace /> },
          { path: '/acara/:id', element: <InternalEventPage /> },
          { path: '/acara/:id/hadir', element: <InternalEventCheckInPage /> },
          { path: '/merch', element: <MerchPage /> },
          { path: '/merch/laporan', element: <MerchReportPage /> },
          { path: '/merch/:id', element: <ProductPage /> },
          { path: '/rapat', element: <MeetingListPage /> },
          { path: '/rapat/baru', element: <MeetingCreatePage /> },
          { path: '/rapat/:id', element: <MeetingPage /> },
          { path: '/rapat/:id/hadir', element: <CheckInPage /> },
          { path: '/unit/departemen/:id', element: <DepartmentOverviewPage /> },
          { path: '/unit/kesekjenan/:id', element: <KesekjenanOverviewPage /> },
          { path: '/unit/biro/:id', element: <BiroOverviewPage /> },
          {
            path: '/admin',
            element: <RequireAdmin />,
            children: [
              { path: 'struktur', element: <StrukturPage /> },
              { path: 'anggota', element: <AnggotaPage /> },
              { path: 'akun', element: <AccountsPage /> },
              { path: 'verifikasi', element: <VerificationsPage /> },
            ],
          },
        ],
      },
    ],
  },
]);

const root = document.getElementById('root');
if (!root) throw new Error('#root element missing from index.html');

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
