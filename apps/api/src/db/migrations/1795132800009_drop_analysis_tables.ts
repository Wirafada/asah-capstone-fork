import type { MigrationBuilder } from 'node-pg-migrate';

export function up(pgm: MigrationBuilder) {
  pgm.sql(`
    DROP INDEX IF EXISTS analysis_cleaned_sales_periode_id_idx;
    DROP TABLE IF EXISTS analysis_cleaned_sales;
    DROP TABLE IF EXISTS analysis_cleaned_products;
    DROP TABLE IF EXISTS analysis_indicators;
  `);
}

export function down(pgm: MigrationBuilder) {
  pgm.sql(`
    CREATE TABLE IF NOT EXISTS analysis_indicators (
      periode text PRIMARY KEY CHECK (periode ~ '^[0-9]{4}-[0-9]{2}$'),
      jumlah_transaksi integer NOT NULL CHECK (jumlah_transaksi >= 0),
      transaksi_lengkap integer NOT NULL CHECK (transaksi_lengkap >= 0),
      total_ekor integer NOT NULL CHECK (total_ekor >= 0),
      total_kg numeric(12,3) NOT NULL CHECK (total_kg >= 0),
      total_uang_rp bigint NOT NULL CHECK (total_uang_rp >= 0),
      rata_uang_per_transaksi_rp integer NOT NULL CHECK (rata_uang_per_transaksi_rp >= 0),
      median_uang_per_transaksi_rp integer NOT NULL CHECK (median_uang_per_transaksi_rp >= 0),
      harga_median_rp integer NOT NULL CHECK (harga_median_rp >= 0),
      harga_tertimbang_rp integer NOT NULL CHECK (harga_tertimbang_rp >= 0),
      harga_min_rp integer NOT NULL CHECK (harga_min_rp >= 0),
      harga_maks_rp integer NOT NULL CHECK (harga_maks_rp >= 0),
      ekor_per_kg numeric(8,2) NOT NULL CHECK (ekor_per_kg >= 0),
      sumber_data text NOT NULL DEFAULT 'asli' CHECK (sumber_data = 'asli')
    );

    CREATE TABLE IF NOT EXISTS analysis_cleaned_products (
      id text PRIMARY KEY DEFAULT 'primary',
      ukuran_ekor_per_kg_min integer NOT NULL CHECK (ukuran_ekor_per_kg_min > 0),
      ukuran_ekor_per_kg_max integer NOT NULL CHECK (ukuran_ekor_per_kg_max >= ukuran_ekor_per_kg_min),
      harga_per_kg_rp integer NOT NULL CHECK (harga_per_kg_rp > 0),
      harga_musim_ramai_min_rp integer NOT NULL CHECK (harga_musim_ramai_min_rp > 0),
      harga_musim_ramai_max_rp integer NOT NULL CHECK (harga_musim_ramai_max_rp >= harga_musim_ramai_min_rp),
      waktu_tersedia text NOT NULL DEFAULT '',
      status_ketersediaan text NOT NULL,
      tersedia_kembali text NOT NULL DEFAULT '',
      cara_pengambilan_tersedia text NOT NULL DEFAULT '',
      catatan_harga text NOT NULL DEFAULT '',
      tanggal_update date NOT NULL,
      sumber_data text NOT NULL DEFAULT 'asli' CHECK (sumber_data = 'asli'),
      ref_sumber text NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS analysis_cleaned_sales (
      id_penjualan text PRIMARY KEY,
      periode text NOT NULL CHECK (periode ~ '^[0-9]{4}-[0-9]{2}$'),
      jumlah_ekor integer CHECK (jumlah_ekor IS NULL OR jumlah_ekor > 0),
      berat_kg numeric(10,3) CHECK (berat_kg IS NULL OR berat_kg > 0),
      uang_masuk_rp bigint CHECK (uang_masuk_rp IS NULL OR uang_masuk_rp > 0),
      harga_per_kg_rp integer CHECK (harga_per_kg_rp IS NULL OR harga_per_kg_rp > 0),
      cara_pengambilan text,
      sumber_data text NOT NULL DEFAULT 'asli' CHECK (sumber_data = 'asli'),
      ref_sumber text NOT NULL DEFAULT '',
      data_lengkap boolean NOT NULL,
      duplikat boolean NOT NULL,
      nilai_tidak_valid boolean NOT NULL,
      harga_di_luar_iqr boolean NOT NULL,
      berat_di_luar_iqr boolean NOT NULL,
      tertulis_habis boolean NOT NULL,
      catatan_cleaning text
    );

    CREATE INDEX IF NOT EXISTS analysis_cleaned_sales_periode_id_idx
      ON analysis_cleaned_sales (periode ASC, id_penjualan ASC);
  `);
}
