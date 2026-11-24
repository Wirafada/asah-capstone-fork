import { lazy, Suspense } from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { LoaderCircle } from 'lucide-react';
import { Toaster } from 'sonner';
import { AdminLayout } from './components/admin-layout';
import { AuthGuard } from './components/auth-guard';
import { useTheme } from './lib/theme';
import { AuthPage } from './pages/auth-page';
import { DashboardPage } from './pages/dashboard-page';
import { StatusPage } from './pages/status-page';

const ProductSettingsPage = lazy(() =>
  import('./pages/product-settings-page').then((m) => ({
    default: m.ProductSettingsPage,
  })),
);
const ComingSoonPage = lazy(() =>
  import('./pages/coming-soon-page').then((m) => ({
    default: m.ComingSoonPage,
  })),
);

function RouteFallback() {
  return (
    <div
      className="flex items-center gap-3 py-12 text-sm text-muted-foreground"
      role="status"
    >
      <LoaderCircle
        className="size-5 animate-spin text-primary"
        aria-hidden="true"
      />
      Memuat halaman…
    </div>
  );
}

export default function App() {
  const { resolved } = useTheme();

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
          <Route element={<AdminLayout />}>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route
              path="/dashboard/product"
              element={
                <Suspense fallback={<RouteFallback />}>
                  <ProductSettingsPage />
                </Suspense>
              }
            />
            <Route
              path="/dashboard/inventory"
              element={
                <Suspense fallback={<RouteFallback />}>
                  <ComingSoonPage
                    title="Stok Siap Jual"
                    phase="Fase 3"
                    description="Pencatatan tambah stok jual, kematian ikan, koreksi stok, dan buku mutasi akan tersedia di Fase 3."
                  />
                </Suspense>
              }
            />
            <Route
              path="/dashboard/harvests"
              element={
                <Suspense fallback={<RouteFallback />}>
                  <ComingSoonPage
                    title="Catatan Panen Kolam"
                    phase="Fase 4"
                    description="Log panen kolam dan pintasan tambah stok sortir akan tersedia di Fase 4."
                  />
                </Suspense>
              }
            />
            <Route
              path="/dashboard/transactions"
              element={
                <Suspense fallback={<RouteFallback />}>
                  <ComingSoonPage
                    title="Transaksi Penjualan"
                    phase="Fase 5"
                    description="Pencatatan transaksi penjualan, pemotongan stok atomik, pembatalan, dan struk WhatsApp akan tersedia di Fase 5."
                  />
                </Suspense>
              }
            />
            <Route
              path="/settings/password"
              element={<AuthPage key="change" mode="change" />}
            />
          </Route>
        </Route>
        <Route
          path="*"
          element={
            <main className="grid min-h-svh place-content-center gap-4 bg-background p-6 text-center text-foreground">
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
      <Toaster richColors position="top-right" closeButton theme={resolved} />
    </BrowserRouter>
  );
}
