import { useCallback, useState } from 'react';
import { toast } from 'sonner';
import {
  describeExportError,
  downloadCsvExport,
  type ExportDataset,
  type ExportFilterParams,
} from '@/api/exports';

/**
 * Manage single-flight CSV download state with standardized Indonesian toast feedback.
 */
export function useCsvExport() {
  const [downloading, setDownloading] = useState<ExportDataset | null>(null);

  const exportCsv = useCallback(
    async (
      dataset: ExportDataset,
      params: ExportFilterParams = {},
    ): Promise<boolean> => {
      if (downloading !== null) return false;
      setDownloading(dataset);
      try {
        const filename = await downloadCsvExport(dataset, params);
        toast.success(`Berhasil mengunduh ${filename}.`);
        return true;
      } catch (failure) {
        const parsed = await describeExportError(failure);
        if (parsed.code === 'RATE_LIMITED') {
          toast.warning(parsed.message);
        } else {
          toast.error(parsed.message);
        }
        return false;
      } finally {
        setDownloading(null);
      }
    },
    [downloading],
  );

  return { downloading, exportCsv };
}
