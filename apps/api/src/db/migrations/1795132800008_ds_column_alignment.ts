import type { MigrationBuilder } from 'node-pg-migrate';

export function up(pgm: MigrationBuilder) {
  pgm.sql(`
    -- 1. products: rename operational columns to DS CSV column names and add metadata columns
    ALTER TABLE products RENAME COLUMN name TO nama_produk;
    ALTER TABLE products RENAME COLUMN description TO deskripsi;
    ALTER TABLE products RENAME COLUMN price_per_kg_idr TO harga_per_kg_rp;
    ALTER TABLE products RENAME COLUMN avg_fish_per_kg TO rata_ikan_per_kg;
    ALTER TABLE products RENAME COLUMN min_order_kg TO minimal_pemesanan_kg;
    ALTER TABLE products RENAME COLUMN low_stock_threshold_kg TO batas_stok_menipis_kg;
    ALTER TABLE products RENAME COLUMN available_weight_kg TO saldo_kg;
    ALTER TABLE products RENAME COLUMN available_fish_count TO saldo_ekor;
    ALTER TABLE products RENAME COLUMN image_url TO url_foto;
    ALTER TABLE products RENAME COLUMN whatsapp_number TO nomor_whatsapp;
    ALTER TABLE products RENAME COLUMN store_address TO alamat;
    ALTER TABLE products RENAME COLUMN operating_hours TO jam_operasional;
    ALTER TABLE products RENAME COLUMN is_active TO aktif;

    ALTER TABLE products
      ADD COLUMN tanggal_update date NOT NULL DEFAULT ((now() AT TIME ZONE 'Asia/Jakarta')::date),
      ADD COLUMN sumber_data text NOT NULL DEFAULT 'sistem'
        CHECK (sumber_data IN ('sintetis', 'asli', 'sistem')),
      ADD COLUMN ref_sumber text NOT NULL DEFAULT '';

    UPDATE products
    SET tanggal_update = (updated_at AT TIME ZONE 'Asia/Jakarta')::date;

    -- 2. harvests: rename operational columns to DS CSV column names and add sumber_data
    ALTER TABLE harvests RENAME COLUMN harvest_date TO tanggal_panen;
    ALTER TABLE harvests RENAME COLUMN pond_location TO kolam;
    ALTER TABLE harvests RENAME COLUMN fish_count TO jumlah_ekor;
    ALTER TABLE harvests RENAME COLUMN weight_kg TO berat_kg;
    ALTER TABLE harvests RENAME COLUMN notes TO catatan;

    ALTER TABLE harvests
      ADD COLUMN sumber_data text NOT NULL DEFAULT 'sistem'
        CHECK (sumber_data IN ('sintetis', 'asli', 'sistem'));

    ALTER INDEX IF EXISTS harvests_date_created_idx
      RENAME TO harvests_tanggal_panen_created_idx;
    ALTER INDEX IF EXISTS harvests_pond_location_trgm_idx
      RENAME TO harvests_kolam_trgm_idx;

    -- 3. transactions: rename operational columns to DS CSV column names and add sumber_data
    ALTER TABLE transactions RENAME COLUMN transaction_date TO tanggal_transaksi;
    ALTER TABLE transactions RENAME COLUMN created_at TO waktu_dicatat;
    ALTER TABLE transactions RENAME COLUMN buyer_name TO nama_pembeli;
    ALTER TABLE transactions RENAME COLUMN weight_kg TO berat_kg;
    ALTER TABLE transactions RENAME COLUMN fish_count TO jumlah_ekor;
    ALTER TABLE transactions RENAME COLUMN price_per_kg_idr TO harga_per_kg_rp;
    ALTER TABLE transactions RENAME COLUMN cash_inflow_idr TO total_rp;
    ALTER TABLE transactions RENAME COLUMN pickup_method TO metode_pengambilan;
    ALTER TABLE transactions RENAME COLUMN void_reason TO alasan_pembatalan;
    ALTER TABLE transactions RENAME COLUMN voided_at TO waktu_dibatalkan;
    ALTER TABLE transactions RENAME COLUMN notes TO catatan;

    ALTER TABLE transactions
      ADD COLUMN sumber_data text NOT NULL DEFAULT 'sistem'
        CHECK (sumber_data IN ('sintetis', 'asli', 'sistem'));

    ALTER INDEX IF EXISTS transactions_date_created_idx
      RENAME TO transactions_tanggal_transaksi_waktu_idx;
    ALTER INDEX IF EXISTS transactions_status_date_idx
      RENAME TO transactions_status_tanggal_idx;

    -- 4. inventory_movements: rename operational columns to DS CSV column names and add admin/sumber_data
    ALTER TABLE inventory_movements RENAME COLUMN created_at TO waktu;
    ALTER TABLE inventory_movements RENAME COLUMN reason TO jenis;
    ALTER TABLE inventory_movements RENAME COLUMN delta_weight_kg TO perubahan_kg;
    ALTER TABLE inventory_movements RENAME COLUMN delta_fish_count TO perubahan_ekor;
    ALTER TABLE inventory_movements RENAME COLUMN balance_weight_kg TO saldo_kg;
    ALTER TABLE inventory_movements RENAME COLUMN balance_fish_count TO saldo_ekor;
    ALTER TABLE inventory_movements RENAME COLUMN notes TO keterangan;

    ALTER TABLE inventory_movements
      ADD COLUMN admin text NOT NULL DEFAULT '',
      ADD COLUMN sumber_data text NOT NULL DEFAULT 'sistem'
        CHECK (sumber_data IN ('sintetis', 'asli', 'sistem'));

    UPDATE inventory_movements m
    SET admin = u.name
    FROM users u
    WHERE m.created_by = u.id;

    ALTER INDEX IF EXISTS inventory_movements_product_created_idx
      RENAME TO inventory_movements_product_waktu_idx;
    ALTER INDEX IF EXISTS inventory_movements_reason_created_idx
      RENAME TO inventory_movements_jenis_waktu_idx;
  `);
}

export function down(pgm: MigrationBuilder) {
  pgm.sql(`
    -- 4. inventory_movements: restore original English column names
    ALTER INDEX IF EXISTS inventory_movements_jenis_waktu_idx
      RENAME TO inventory_movements_reason_created_idx;
    ALTER INDEX IF EXISTS inventory_movements_product_waktu_idx
      RENAME TO inventory_movements_product_created_idx;

    ALTER TABLE inventory_movements
      DROP COLUMN IF EXISTS sumber_data,
      DROP COLUMN IF EXISTS admin;

    ALTER TABLE inventory_movements RENAME COLUMN keterangan TO notes;
    ALTER TABLE inventory_movements RENAME COLUMN saldo_ekor TO balance_fish_count;
    ALTER TABLE inventory_movements RENAME COLUMN saldo_kg TO balance_weight_kg;
    ALTER TABLE inventory_movements RENAME COLUMN perubahan_ekor TO delta_fish_count;
    ALTER TABLE inventory_movements RENAME COLUMN perubahan_kg TO delta_weight_kg;
    ALTER TABLE inventory_movements RENAME COLUMN jenis TO reason;
    ALTER TABLE inventory_movements RENAME COLUMN waktu TO created_at;

    -- 3. transactions: restore original English column names
    ALTER INDEX IF EXISTS transactions_status_tanggal_idx
      RENAME TO transactions_status_date_idx;
    ALTER INDEX IF EXISTS transactions_tanggal_transaksi_waktu_idx
      RENAME TO transactions_date_created_idx;

    ALTER TABLE transactions
      DROP COLUMN IF EXISTS sumber_data;

    ALTER TABLE transactions RENAME COLUMN catatan TO notes;
    ALTER TABLE transactions RENAME COLUMN waktu_dibatalkan TO voided_at;
    ALTER TABLE transactions RENAME COLUMN alasan_pembatalan TO void_reason;
    ALTER TABLE transactions RENAME COLUMN metode_pengambilan TO pickup_method;
    ALTER TABLE transactions RENAME COLUMN total_rp TO cash_inflow_idr;
    ALTER TABLE transactions RENAME COLUMN harga_per_kg_rp TO price_per_kg_idr;
    ALTER TABLE transactions RENAME COLUMN jumlah_ekor TO fish_count;
    ALTER TABLE transactions RENAME COLUMN berat_kg TO weight_kg;
    ALTER TABLE transactions RENAME COLUMN nama_pembeli TO buyer_name;
    ALTER TABLE transactions RENAME COLUMN waktu_dicatat TO created_at;
    ALTER TABLE transactions RENAME COLUMN tanggal_transaksi TO transaction_date;

    -- 2. harvests: restore original English column names
    ALTER INDEX IF EXISTS harvests_kolam_trgm_idx
      RENAME TO harvests_pond_location_trgm_idx;
    ALTER INDEX IF EXISTS harvests_tanggal_panen_created_idx
      RENAME TO harvests_date_created_idx;

    ALTER TABLE harvests
      DROP COLUMN IF EXISTS sumber_data;

    ALTER TABLE harvests RENAME COLUMN catatan TO notes;
    ALTER TABLE harvests RENAME COLUMN berat_kg TO weight_kg;
    ALTER TABLE harvests RENAME COLUMN jumlah_ekor TO fish_count;
    ALTER TABLE harvests RENAME COLUMN kolam TO pond_location;
    ALTER TABLE harvests RENAME COLUMN tanggal_panen TO harvest_date;

    -- 1. products: restore original English column names
    ALTER TABLE products
      DROP COLUMN IF EXISTS ref_sumber,
      DROP COLUMN IF EXISTS sumber_data,
      DROP COLUMN IF EXISTS tanggal_update;

    ALTER TABLE products RENAME COLUMN aktif TO is_active;
    ALTER TABLE products RENAME COLUMN jam_operasional TO operating_hours;
    ALTER TABLE products RENAME COLUMN alamat TO store_address;
    ALTER TABLE products RENAME COLUMN nomor_whatsapp TO whatsapp_number;
    ALTER TABLE products RENAME COLUMN url_foto TO image_url;
    ALTER TABLE products RENAME COLUMN saldo_ekor TO available_fish_count;
    ALTER TABLE products RENAME COLUMN saldo_kg TO available_weight_kg;
    ALTER TABLE products RENAME COLUMN batas_stok_menipis_kg TO low_stock_threshold_kg;
    ALTER TABLE products RENAME COLUMN minimal_pemesanan_kg TO min_order_kg;
    ALTER TABLE products RENAME COLUMN rata_ikan_per_kg TO avg_fish_per_kg;
    ALTER TABLE products RENAME COLUMN harga_per_kg_rp TO price_per_kg_idr;
    ALTER TABLE products RENAME COLUMN deskripsi TO description;
    ALTER TABLE products RENAME COLUMN nama_produk TO name;
  `);
}
