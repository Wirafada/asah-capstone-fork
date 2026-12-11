# Data DS untuk Tim Full Stack

Dec 6, 2026 · @Arbaz

## File yang diterima tim Full Stack

Tim FS menerima dua kelompok data, yaitu data demo web sintetis untuk diisi ke database, dan data hasil analisis dari buku penjualan asli.&#32;

| File                                    | Isi                                                     | Baris | Dipakai untuk              |
| --------------------------------------- | ------------------------------------------------------- | ----- | -------------------------- |
| `data/sintetis/produk_toko.csv`         | Pengaturan Produk & Toko                                | 1     | Seed halaman Produk & Toko |
| `data/sintetis/panen.csv`               | Panen 5 kolam budidaya, 3 tahun                         | 33    | Seed menu Panen            |
| `data/sintetis/transaksi.csv`           | Transaksi penjualan (7 di antaranya dibatalkan)         | 276   | Seed menu Transaksi        |
| `data/sintetis/mutasi_stok.csv`         | Perubahan stok kolam penjualan beserta saldo            | 324   | Seed menu Stok             |
| `data/sintetis/metadata.json`           | Seed, `tanggal_akhir`, rentang, perintah pembuat        | –     | Cek versi data             |
| `data/processed/indikator_analisis.csv` | Ringkasan per periode dari data asli (Feb dan Jun 2026) | 2     | Dashboard analisis         |
| `data/processed/penjualan_bersih.csv`   | 72 transaksi asli hasil cleaning                        | 72    | Analisis lanjutan          |

Data demo mencakup 24 Des 2023 sampai 23 Des 2026 dan semua barisnya berlabel `sumber_data = sintetis`.&#32;

## Aturan umum file

Semua file memakai aturan yang sama, jadi bisa dibaca langsung tanpa konversi format.

| Aturan            | Ketentuan                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------- |
| Format            | CSV, UTF-8, pemisah koma, baris pertama nama kolom                                                      |
| Angka desimal     | Titik (`5.01`). Berat data demo selalu 2 angka desimal; berat data asli hingga 3 angka desimal          |
| Pemisah ribuan    | Tidak ada (`199000`)                                                                                    |
| Tanggal dan waktu | Tanggal `YYYY-MM-DD`; periode `YYYY-MM`; waktu ISO 8601 dengan zona waktu (`2026-02-21T08:30:00+07:00`) |
| Sel kosong        | Kolom opsional tidak diisi (data demo) atau tidak tercatat di buku (data asli), bukan nol               |
| Nama kolom        | Huruf kecil, kata dipisah garis bawah, satuan sebagai akhiran (`_kg`, `_rp`)                            |
| Label sumber      | Kolom `sumber_data`: `sintetis` untuk data demo, `asli` untuk data dari buku UMKM                       |

## Data demo web (`data/sintetis/`)

Empat tabel ini mengikuti form web dan dimuat langsung ke database (seed), karena form mutasi stok tidak punya input tanggal. Semua baris adalah data contoh: nama pembeli fiktif, dan angka per bulan bukan catatan asli UMKM. FS perlu memberi **label "data contoh"** di web

Kolom **Diisi oleh**: _form_ = diisi pengguna di form web; _sistem_ = dibuat otomatis oleh web (di CSV hanya untuk pengecekan, FS boleh menghitung ulang); _DS_ = tambahan tim DS, tidak ada di form web.

### `produk_toko.csv` (1 baris)

| Kolom                   | Tipe               | Wajib | Diisi oleh | Nilai demo                                             |
| ----------------------- | ------------------ | ----- | ---------- | ------------------------------------------------------ |
| `nama_produk`           | teks               | ya    | form       | `Ikan Gurame Segar`                                    |
| `deskripsi`             | teks               | tidak | form       | `Gurame konsumsi dari kolam sendiri`                   |
| `harga_per_kg_rp`       | bilangan bulat > 0 | ya    | form       | `47500`                                                |
| `rata_ikan_per_kg`      | desimal (1 angka)  | ya    | form       | `3.9`                                                  |
| `minimal_pemesanan_kg`  | desimal (2 angka)  | ya    | form       | `1.00`                                                 |
| `batas_stok_menipis_kg` | desimal (2 angka)  | ya    | form       | `10.00`                                                |
| `nomor_whatsapp`        | angka, awalan `62` | ya    | form       | `6281234567890` (contoh, bukan nomor PIC)              |
| `alamat`                | teks               | tidak | form       | `Kabupaten Jombang, Jawa Timur`                        |
| `jam_operasional`       | teks               | tidak | form       | `Senin–Minggu, 07.00–17.00 WIB` (contoh)               |
| `tanggal_update`        | tanggal            | ya    | sistem     | = `tanggal_akhir`                                      |
| `sumber_data`           | teks               | ya    | DS         | `sintetis`                                             |
| `ref_sumber`            | teks               | ya    | DS         | asal tiap nilai (jawaban UMKM, data buku, atau contoh) |

Foto produk tidak termasuk data demo. Admin mengunggah foto sendiri lewat web, jadi file ini tidak punya kolom foto.

### `panen.csv`

Satu baris = satu kegiatan panen dari satu kolam budidaya. Panen **tidak otomatis menambah stok**; stok bertambah lewat mutasi `masuk`.

| Kolom           | Tipe                       | Wajib                                      | Diisi oleh | Contoh                                                   |
| --------------- | -------------------------- | ------------------------------------------ | ---------- | -------------------------------------------------------- |
| `id_panen`      | teks                       | ya                                         | sistem     | `PN001`                                                  |
| `tanggal_panen` | tanggal                    | ya                                         | form       | `2026-02-14`                                             |
| `kolam`         | teks (maks. 120 karakter)  | opsional di web, selalu diisi di data demo | form       | `Kolam Budidaya 1` sampai `Kolam Budidaya 5`             |
| `jumlah_ekor`   | bilangan bulat ≥ 1         | ya                                         | form       | `190`                                                    |
| `berat_kg`      | desimal (2 angka) ≥ 0.01   | ya                                         | form       | `47.50`                                                  |
| `catatan`       | teks (maks. 1000 karakter) | tidak                                      | form       | `170 ekor layak jual, 20 dikembalikan ke kolam budidaya` |
| `sumber_data`   | teks                       | ya                                         | DS         | `sintetis`                                               |

### `transaksi.csv`

| Kolom                | Tipe                                                     | Wajib                   | Diisi oleh                               | Contoh                      |
| -------------------- | -------------------------------------------------------- | ----------------------- | ---------------------------------------- | --------------------------- |
| `id_transaksi`       | teks                                                     | ya                      | sistem                                   | `TRX0001`                   |
| `tanggal_transaksi`  | tanggal                                                  | ya                      | form                                     | `2026-02-21`                |
| `waktu_dicatat`      | waktu ISO 8601                                           | ya                      | sistem                                   | `2026-02-21T08:30:00+07:00` |
| `nama_pembeli`       | teks (maks. 120 karakter), fiktif                        | tidak                   | form                                     | `Pembeli 07`                |
| `berat_kg`           | desimal (2 angka) ≥ 0.01                                 | ya                      | form                                     | `2.00`                      |
| `jumlah_ekor`        | bilangan bulat ≥ 1                                       | ya                      | form                                     | `8`                         |
| `harga_per_kg_rp`    | bilangan bulat ≥ 1                                       | ya                      | form (bawaan harga produk, boleh diubah) | `45000`                     |
| `total_rp`           | bilangan bulat = pembulatan `berat_kg × harga_per_kg_rp` | ya                      | sistem                                   | `90000`                     |
| `metode_pengambilan` | `lokasi` / `cod` / `antar`                               | ya                      | form                                     | `cod`                       |
| `status`             | `selesai` / `dibatalkan`                                 | ya                      | form                                     | `selesai`                   |
| `alasan_pembatalan`  | teks (maks. 500 karakter)                                | wajib jika `dibatalkan` | form                                     | `Salah memasukkan berat`    |
| `waktu_dibatalkan`   | waktu ISO 8601                                           | wajib jika `dibatalkan` | sistem                                   | `2026-02-21T09:00:00+07:00` |
| `catatan`            | teks (maks. 1000 karakter)                               | tidak                   | form                                     | `Gurame dibersihkan`        |
| `sumber_data`        | teks                                                     | ya                      | DS                                       | `sintetis`                  |

### `mutasi_stok.csv`

Satu baris = satu perubahan stok di kolam penjualan (stok siap jual).

| Kolom            | Tipe                                                             | Wajib                                                                                          | Diisi oleh       | Contoh                                              |
| ---------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ---------------- | --------------------------------------------------- |
| `id_mutasi`      | teks                                                             | ya                                                                                             | sistem           | `MS0001`                                            |
| `waktu`          | waktu ISO 8601                                                   | ya                                                                                             | sistem           | `2026-02-21T08:30:00+07:00`                         |
| `jenis`          | `masuk` / `terjual` / `kematian` / `koreksi` / `batal_transaksi` | ya                                                                                             | form atau sistem | `terjual`                                           |
| `perubahan_kg`   | desimal (2 angka), bertanda                                      | ya                                                                                             | form atau sistem | `-2.00`                                             |
| `perubahan_ekor` | bilangan bulat, bertanda                                         | ya                                                                                             | form atau sistem | `-8`                                                |
| `saldo_kg`       | desimal (2 angka) ≥ 0                                            | ya                                                                                             | sistem           | `21.50`                                             |
| `saldo_ekor`     | bilangan bulat ≥ 0                                               | ya                                                                                             | sistem           | `86`                                                |
| `id_referensi`   | teks                                                             | wajib untuk `terjual` dan `batal_transaksi` (`TRX…`); untuk `masuk` berisi `PN…` (tambahan DS) | sistem / DS      | `TRX0001`, `PN001`                                  |
| `keterangan`     | teks (maks. 500 karakter)                                        | wajib untuk `koreksi`                                                                          | form atau sistem | `Hasil sortir panen Kolam Budidaya 1 — 14 Feb 2026` |
| `admin`          | teks                                                             | ya                                                                                             | sistem           | `Pemilik`                                           |
| `sumber_data`    | teks                                                             | ya                                                                                             | DS               | `sintetis`                                          |

Tanda per jenis: `masuk` (+kg, +ekor), `terjual` (−), `kematian` (−, minimal 1 ekor dan 0,01 kg), `koreksi` (boleh + atau −, tidak boleh keduanya 0), `batal_transaksi` (kebalikan persis mutasi `terjual` transaksinya).

### Padanan nilai dengan web

| Kolom                | Nilai di CSV                                                     | Nilai di web                                                      |
| -------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------- |
| `metode_pengambilan` | `lokasi` / `cod` / `antar`                                       | `pickup_at_store` / `cod` / `deliver`                             |
| `status`             | `selesai` / `dibatalkan`                                         | `completed` / `voided`                                            |
| `jenis` (mutasi)     | `masuk` / `terjual` / `kematian` / `koreksi` / `batal_transaksi` | `restock` / `sale` / `mortality` / `correction` / `void_reversal` |

### Aturan antar tabel

Semua aturan ini sudah dicek di notebook DS sebelum file diserahkan.

1. Setiap transaksi, termasuk yang dibatalkan, punya tepat satu mutasi `terjual` dengan angka yang sama dan waktu = `waktu_dicatat`.
2. Transaksi yang dibatalkan juga punya tepat satu mutasi `batal_transaksi` pada `waktu_dibatalkan`, tidak dihitung sebagai kas masuk, dan tidak boleh dibatalkan dua kali.
3. Mutasi `masuk` merujuk `id_panen`, tanggalnya ≥ `tanggal_panen`, dan total masuk per panen ≤ hasil panen (ekor dan kg).
4. Saldo = saldo sebelumnya + perubahan, diurutkan menurut waktu dan dimulai dari 0. Saldo tidak pernah di bawah nol, dan transaksi tidak melebihi saldo.
5. Saldo 0 boleh berlangsung lama (stok habis), misalnya Juli–November setiap tahun.
6. Semua tanggal berada dalam rentang 3 tahun sampai `tanggal_akhir` (sekarang 24 Des 2023 – 23 Des 2026). Tidak ada tanggal setelah `tanggal_akhir`.

## Data hasil analisis (`data/processed/`)

Kedua file ini berasal dari **buku penjualan asli** (Februari dan Juni 2026) dan berlabel `sumber_data = asli`. Angkanya tidak boleh dicampur, dibandingkan, atau ditampilkan sebagai angka yang sama dengan data demo web, karena Februari dan Juni 2026 di data demo sengaja berbeda dari buku.

### `indikator_analisis.csv` (2 baris, satu per periode)

Untuk dashboard analisis. Angkanya sudah dicocokkan dengan hasil analisis P1–P4 di notebook.

| Kolom                          | Tipe              | Satuan    | Contoh (Jun 2026) | Keterangan                                             |
| ------------------------------ | ----------------- | --------- | ----------------- | ------------------------------------------------------ |
| `periode`                      | teks              | `YYYY-MM` | `2026-06`         | Periode                                                |
| `jumlah_transaksi`             | bilangan bulat    | transaksi | `42`              | Semua transaksi di periode itu                         |
| `transaksi_lengkap`            | bilangan bulat    | transaksi | `34`              | Transaksi yang ekor, berat, dan uang masuknya tercatat |
| `total_ekor`                   | bilangan bulat    | ekor      | `334`             | Ikan terjual; sama dengan stok keluar                  |
| `total_kg`                     | desimal (3 angka) | kg        | `76.62`           | Berat terjual; sama dengan stok keluar                 |
| `total_uang_rp`                | bilangan bulat    | Rupiah    | `3927000`         | Pendapatan: semua uang masuk yang tercatat             |
| `rata_uang_per_transaksi_rp`   | bilangan bulat    | Rupiah    | `95780`           | Rata-rata uang masuk per transaksi                     |
| `median_uang_per_transaksi_rp` | bilangan bulat    | Rupiah    | `68000`           | Uang masuk per transaksi yang umum (median)            |
| `harga_median_rp`              | bilangan bulat    | Rp/kg     | `45464`           | Harga umum (median harga per kg)                       |
| `harga_tertimbang_rp`          | bilangan bulat    | Rp/kg     | `46802`           | Uang masuk dari transaksi berberat ÷ total beratnya    |
| `harga_min_rp`                 | bilangan bulat    | Rp/kg     | `44444`           | Harga per kg terendah                                  |
| `harga_maks_rp`                | bilangan bulat    | Rp/kg     | `55000`           | Harga per kg tertinggi                                 |
| `ekor_per_kg`                  | desimal (2 angka) | ekor/kg   | `3.95`            | Ukuran ikan: median ekor ÷ kg per transaksi            |
| `sumber_data`                  | teks              | –         | `asli`            | Selalu `asli`                                          |

Catatan pemakaian:

- Hanya ada dua periode, jadi "tren" dibaca sebagai perbandingan kedua baris.
- Stok tersedia tidak bisa dihitung dari data asli, karena buku tidak mencatat stok masuk.
- Harga pasar (FishInfo) tidak ada di file ini dan tidak perlu ditampilkan bersama harga UMKM.

### `penjualan_bersih.csv` (72 transaksi)

Hasil cleaning buku penjualan. Tidak ada transaksi yang dihapus dan tidak ada nilai kosong yang diisi; masalah data ditandai di kolom penanda.

| Kolom               | Tipe                     | Satuan    | Contoh                          | Keterangan                                                             |
| ------------------- | ------------------------ | --------- | ------------------------------- | ---------------------------------------------------------------------- |
| `id_penjualan`      | teks                     | –         | `PJ001`                         | ID transaksi                                                           |
| `periode`           | teks                     | `YYYY-MM` | `2026-02`                       | Bulan transaksi (buku tidak mencatat tanggal)                          |
| `jumlah_ekor`       | bilangan bulat           | ekor      | `19`                            | Ikan terjual                                                           |
| `berat_kg`          | desimal (hingga 3 angka) | kg        | `5.01`                          | Berat terjual                                                          |
| `uang_masuk_rp`     | bilangan bulat           | Rupiah    | `199000`                        | Uang diterima, sudah dikurangi potongan jika ada                       |
| `harga_per_kg_rp`   | bilangan bulat           | Rp/kg     | `39721`                         | `uang_masuk_rp ÷ berat_kg`; kosong jika berat atau uang tidak tercatat |
| `cara_pengambilan`  | teks                     | –         | –                               | Selalu kosong (tidak dicatat di buku)                                  |
| `sumber_data`       | teks                     | –         | `asli`                          | Label sumber                                                           |
| `ref_sumber`        | teks                     | –         | `buku hal. 1 baris 1`           | Halaman dan baris buku                                                 |
| `data_lengkap`      | boolean                  | –         | `True`                          | Ekor, berat, dan uang masuk tercatat semua (62 dari 72)                |
| `duplikat`          | boolean                  | –         | `False`                         | Baris sama persis; tidak dihitung di total dan harga (di data asli 0)  |
| `nilai_tidak_valid` | boolean                  | –         | `False`                         | Berat atau periode tidak valid lalu dikosongkan (di data asli 0)       |
| `harga_di_luar_iqr` | boolean                  | –         | `False`                         | Harga per kg di luar batas IQR periodenya; tidak dihapus               |
| `berat_di_luar_iqr` | boolean                  | –         | `False`                         | Berat di luar batas IQR periodenya; tidak dihapus                      |
| `tertulis_habis`    | boolean                  | –         | `False`                         | Baris buku bertuliskan "habis"                                         |
| `catatan_cleaning`  | teks                     | –         | `tidak tercatat di buku: berat` | Keterangan nilai kosong atau keputusan cleaning                        |

Untuk total dan harga, abaikan baris `duplikat = True`. Sel kosong berarti tidak tercatat di buku, bukan nol.

##
