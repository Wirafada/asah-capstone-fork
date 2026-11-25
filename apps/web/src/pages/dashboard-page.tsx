import { Link } from 'react-router-dom';
import { ArrowRight, Fish, KeyRound, Store, Waves } from 'lucide-react';
import { useAdminProduct } from '@/hooks/use-admin-product';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { formatKg, formatRupiah } from '@/lib/format';

export function DashboardPage() {
  const { product, loading, error, reload } = useAdminProduct();

  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.02em]">
          Ringkasan
        </h1>
        <p className="text-sm leading-[1.6] text-muted-foreground">
          Kelola informasi produk, kontak WhatsApp, dan pantau stok siap jual
          usaha gurame Anda.
        </p>
      </div>

      {error && (
        <Alert variant="warning" className="items-center justify-between">
          <span>{error}</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11 sm:min-h-9"
            onClick={() => {
              void reload();
            }}
          >
            Muat ulang
          </Button>
        </Alert>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Stok Siap Jual Saat Ini</CardTitle>
            <CardDescription>
              Diperbarui otomatis dari mutasi stok dan transaksi penjualan.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {loading ? (
              <p className="font-mono text-sm text-muted-foreground">
                Memuat data produk…
              </p>
            ) : product ? (
              <>
                <p className="font-mono text-[28px] font-semibold tracking-tight">
                  {formatKg(product.availableWeightKg)} kg
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    variant={
                      product.availableWeightKg > 0 ? 'masuk' : 'neutral'
                    }
                  >
                    <span className="font-mono">
                      {product.availableFishCount} ekor hidup
                    </span>
                  </Badge>
                  <span className="font-mono text-[13px] text-muted-foreground">
                    Harga aktif: {formatRupiah(product.pricePerKgIdr)} / kg
                  </span>
                </div>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                Data produk belum tersedia. Jalankan seeder produk terlebih
                dahulu.
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Pengaturan &amp; Akses Cepat</CardTitle>
            <CardDescription>
              Grafik KPI penjualan, transaksi, dan ekspor CSV akan aktif setelah
              Fase 5–7 selesai.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            <Button asChild className="w-full justify-between">
              <Link to="/dashboard/inventory">
                <span className="flex items-center gap-2">
                  <Fish aria-hidden="true" />
                  Kelola Stok Siap Jual
                </span>
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <Button
              variant="outline"
              asChild
              className="w-full justify-between"
            >
              <Link to="/dashboard/harvests">
                <span className="flex items-center gap-2">
                  <Waves aria-hidden="true" />
                  Catat Panen Kolam
                </span>
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <Button
              variant="outline"
              asChild
              className="w-full justify-between"
            >
              <Link to="/dashboard/product">
                <span className="flex items-center gap-2">
                  <Store aria-hidden="true" />
                  Buka Pengaturan Produk &amp; Toko
                </span>
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <Button
              variant="outline"
              asChild
              className="w-full justify-between"
            >
              <Link to="/settings/password">
                <span className="flex items-center gap-2">
                  <KeyRound aria-hidden="true" />
                  Ubah Kata Sandi Admin
                </span>
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
