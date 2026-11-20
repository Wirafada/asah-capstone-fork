import { StatusPage } from './pages/status-page';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AuthGuard } from './components/auth-guard';
import { AuthPage } from './pages/auth-page';
import { DashboardPage } from './pages/dashboard-page';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<StatusPage />} />
        <Route element={<AuthGuard guest />}>
          <Route
            path="/login"
            element={<AuthPage key="login" mode="login" />}
          />
        </Route>
        <Route
          path="/forgot-password"
          element={<AuthPage key="forgot" mode="forgot" />}
        />
        <Route
          path="/reset-password"
          element={<AuthPage key="reset" mode="reset" />}
        />
        <Route element={<AuthGuard />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route
            path="/settings/password"
            element={<AuthPage key="change" mode="change" />}
          />
        </Route>
        <Route
          path="*"
          element={
            <main className="grid min-h-svh place-content-center gap-4 p-6 text-center">
              <h1 className="text-2xl font-semibold">
                Halaman tidak ditemukan
              </h1>
              <Link to="/" className="text-primary underline">
                Kembali ke beranda
              </Link>
            </main>
          }
        />
      </Routes>
      <Toaster richColors position="top-right" closeButton />
    </BrowserRouter>
  );
}
