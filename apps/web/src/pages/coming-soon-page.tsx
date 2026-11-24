import { Link } from 'react-router-dom';
import { ArrowLeft, Clock3 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';

export function ComingSoonPage({
  title,
  phase,
  description,
}: {
  title: string;
  phase: string;
  description: string;
}) {
  return (
    <div className="mx-auto grid max-w-xl gap-6">
      <div className="grid gap-2">
        <Badge variant="neutral">Segera Hadir • {phase}</Badge>
        <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.02em]">
          {title}
        </h1>
      </div>
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2 text-primary">
            <Clock3 className="size-5" aria-hidden="true" />
            <CardTitle>Modul sedang dalam tahap pengembangan</CardTitle>
          </div>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button asChild>
            <Link to="/dashboard/product">Buka Produk &amp; Toko</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link to="/dashboard">
              <ArrowLeft aria-hidden="true" />
              Kembali ke Ringkasan
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
