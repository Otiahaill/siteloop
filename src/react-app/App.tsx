import { Navigate, Route, Routes } from "react-router-dom";
import { SessionProvider, useSession } from "./session";
import { AuthPage } from "./pages/AuthPage";
import { Shell } from "./pages/Shell";
import { DashboardPage } from "./pages/DashboardPage";
import { JobsPage } from "./pages/JobsPage";
import { JobDetailPage } from "./pages/JobDetailPage";
import { DocumentsPage } from "./pages/DocumentsPage";
import { DocumentBuilderPage } from "./pages/DocumentBuilderPage";
import { ClientsPage } from "./pages/ClientsPage";
import { ClientDetailPage } from "./pages/ClientDetailPage";
import { CrewPage } from "./pages/CrewPage";
import { BrandStudioPage } from "./pages/BrandStudioPage";
import { MorePage } from "./pages/MorePage";
import { OnboardingPage } from "./pages/OnboardingPage";
import { TeamPage } from "./pages/TeamPage";
import { JoinPage } from "./pages/JoinPage";
import { ClientReportPage } from "./pages/ClientReportPage";
import { TechnicianApp } from "./pages/TechnicianApp";
import { ReviewsPage } from "./pages/ReviewsPage";
import { FormsPage } from "./pages/FormsPage";
import { LeadsPage } from "./pages/LeadsPage";
import { PublicFormPage } from "./pages/PublicFormPage";
import { PublicDocumentPage } from "./pages/PublicDocumentPage";
import { JobProofPage } from "./pages/JobProofPage";
import { CacheProvider } from "./cache-context";
import { useAppIdentity } from "./app-identity";
import { UpdateBanner } from "./components/UpdateBanner";
import { TestCopyBanner } from "./components/TestCopyBanner";
import { AdminApp } from "./admin/AdminApp";
import { HelpPage } from "./pages/HelpPage";
import { RuntimeBanners } from "./components/RuntimeBanners";

function Gate() {
  const { loading, user, onboardingCompleted, branding, role } = useSession();
  useAppIdentity(branding, Boolean(user));
  if (loading) return <div className="auth-screen muted">Loading Site Loop…</div>;
  if (!user) return <AuthPage />;
  if (role === "technician") return <TechnicianApp />;
  if (!onboardingCompleted) return <OnboardingPage />;
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/jobs" element={<JobsPage />} />
        <Route path="/jobs/:id" element={<JobDetailPage />} />
        <Route path="/documents" element={<DocumentsPage />} />
        <Route path="/documents/new" element={<DocumentBuilderPage />} />
        <Route path="/documents/:id" element={<DocumentBuilderPage />} />
        <Route path="/clients" element={<ClientsPage />} />
        <Route path="/clients/:id" element={<ClientDetailPage />} />
        <Route path="/crew" element={<CrewPage />} />
        <Route path="/team" element={<TeamPage />} />
        <Route path="/reviews" element={<ReviewsPage />} />
        <Route path="/forms" element={<FormsPage />} />
        <Route path="/leads" element={<LeadsPage />} />
        <Route path="/job-proof" element={<JobProofPage />} />
        <Route path="/brand" element={role === "owner" ? <BrandStudioPage /> : <Navigate to="/" replace />} />
        <Route path="/more" element={<MorePage />} />
        <Route path="/help" element={<HelpPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

function isAdminSurface() {
  const host = window.location.hostname;
  return host === "admin.siteloop.site" || host === "admin-staging.siteloop.site" || host.startsWith("admin.") || window.location.pathname.startsWith("/admin");
}

export function App() {
  if (isAdminSurface()) return <AdminApp />;
  return (
    <SessionProvider>
      <CacheProvider>
        <TestCopyBanner />
        <UpdateBanner />
        <RuntimeBanners />
        <Routes>
          <Route path="/join/:token" element={<JoinPage />} />
          <Route path="/r/:token" element={<ClientReportPage />} />
          <Route path="/f/:slug" element={<PublicFormPage />} />
          <Route path="/q/:token" element={<PublicDocumentPage />} />
          <Route path="/i/:token" element={<PublicDocumentPage />} />
          <Route path="*" element={<Gate />} />
        </Routes>
      </CacheProvider>
    </SessionProvider>
  );
}
