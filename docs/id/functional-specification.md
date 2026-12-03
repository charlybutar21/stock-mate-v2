# Spesifikasi Fitur & Panduan Penggunaan — Stock-Mate v2 (Bahasa Indonesia)

> **Kembali ke Panduan Utama:** [docs/id/README.md](README.md)  
> **Versi Inggris:** [docs/functional-specification.md](../functional-specification.md)

---

## 1. Peran Pengguna & Hak Akses

| Peran | Apa yang Bisa Dilakukan |
| :--- | :--- |
| **Tamu (Belum Login)** | Membuka halaman `/login` dan `/register`, mengecek health endpoint, serta mengakses snapshot katalog publik (`GET /api/v1/catalog/snapshot`). |
| **Investor Terdaftar** | Akses penuh ke Portofolio pribadi (`/portfolio`), Watchlist Kustom (`/watchlist`), Screener IHSG (`/screener`), Detail Saham instan (`/stocks/:ticker`), Simulator universal (`/simulator`), dan ambil harga live per ticker. **Hanya bisa melihat & mengubah data miliknya sendiri** (data user lain selalu dibalas `404`). |
| **Admin / Cron** | Menjalankan sinkronisasi penuh seluruh IHSG (`POST /api/v1/watchlist/catalog/sync`) menggunakan header `Authorization: Bearer <CATALOG_SYNC_SECRET>` saat secret diaktifkan. |

---

## 2. Navigasi Aplikasi

Di desktop, navigasi utama berada di bar atas; di HP, navigasi berada di **Bottom Tab Bar** 4 menu DDD yang seimbang (`grid-cols-4`) pada [`AppShell.tsx`](../../src/client/components/ui/AppShell.tsx):
1. **Portofolio (`/portfolio`)** — Halaman utama default (saham dimiliki & Allocation X-Ray)
2. **Watchlist (`/watchlist`)** — Daftar pantauan kustom & kandidat pantauan
3. **Screener (`/screener`, redirect dari `/radar`)** — Satu pintu screener ~900 saham IHSG
4. **Simulator (`/simulator`)** — Simulator transaksi universal untuk semua saham IHSG

Di sudut kanan atas tersedia tombol ganti **Tema (Terang/Gelap)**, **Bahasa (`EN`/`ID`)**, inisial profil, dan tombol **Keluar (Logout)**.

---

## 3. Modul 1: Autentikasi (`/login` & `/register`)

- **Daftar Akun (`/register`):** Membutuhkan Nama (`2–80` karakter), Email valid (otomatis huruf kecil), dan Password (`8–128` karakter, minimal 1 huruf dan 1 angka). Jika email sudah terpakai, sistem memberi pesan error netral agar privasi akun lain tetap terjaga.
- **Masuk (`/login`):** Memverifikasi password (dengan rate limit IP `15/menit` + throttle per akun `10/15 menit` berbasis hash SHA-256 email), menghapus sesi kedaluwarsa, membatasi maksimal **5 perangkat/sesi aktif** (sesi paling lama otomatis keluar), lalu langsung masuk ke `/portfolio`.
- **Keluar (Logout):** Idempoten (tetap sukses `204` walau sesi sudah habis), langsung mencabut cookie akses & sesi di server, membersihkan cache data browser, dan mengarahkan ke `/login`.

---

## 4. Modul 2: Portofolio (`/portfolio`) & Watchlist (`/watchlist`)

Dua bounded context dipisah tegas agar fokus dan seimbang:

### A. Halaman Portofolio ([`PortfolioPage.tsx`](../../src/client/features/portfolio/PortfolioPage.tsx))
- Menampilkan khusus saham yang dimiliki (`ownedLots > 0`) dengan harga pasar terbaru dari Edge snapshot.
- **4 Kartu KPI Portofolio ([`PortfolioOverviewSection.tsx`](../../src/client/features/watchlist/PortfolioOverviewSection.tsx)):** Nilai Portofolio + Unrealized P/L (Rp & %), Modal Diinvestasikan + Jumlah Emiten/Lot, **Komposisi Valuasi Portofolio** (Undervalued / Fairly Valued / Overvalued), dan **Rata-Rata Skor Kualitas (FQS)**.
- **Tombol Privacy (Ikon Mata):** Menyembunyikan nominal Rupiah (`Rp •••••••`) dan jumlah lot (`•••`) saat membuka aplikasi di tempat umum.
- **Mode Hitung `Broker Gross` vs `Net After Fees`:**
  - `Broker Gross` (default di UI): Menampilkan persentase return bruto seperti layar portofolio Stockbit.
  - `Net After Fees`: Sudah memperhitungkan fee beli `0,15%` ke modal dan memotong fee jual `0,25%` dari nilai pasar.
- **Allocation Risk X-Ray:** Baris status 1-baris (`Seimbang` atau `Peringatan Konsentrasi`) yang bisa diklik untuk membuka 2 diagram donat interaktif (bobot per saham `> 25%` vs per sektor `> 40%`).
- Jika portofolio masih kosong, muncul panduan pemula untuk **Jelajahi Screener** atau **Catat Saham yang Dimiliki**.

### B. Halaman Watchlist ([`WatchlistPage.tsx`](../../src/client/features/watchlist/WatchlistPage.tsx))
- Fokus pada **Custom Watchlist** (maks. **30** daftar pantauan sendiri, maks. **100** saham/daftar) dan **Kandidat Pantauan** (`ownedLots === 0`).
- Seluruh pemfilteran dan pengurutan daftar berjalan **100% di browser** di atas Edge snapshot (`useCustomWatchlistStocks`, 0 pembacaan D1 katalog per klik grup).
- Tambah saham cepat lewat kotak pencarian autocomplete ([`CustomWatchlistQuickAdd.tsx`](../../src/client/features/watchlist/CustomWatchlistQuickAdd.tsx)) atau menu tombol `+` di setiap baris saham.

### C. Tambah/Edit Saham & Auto-Fetch Live
- Di modal [`StockFormModal.tsx`](../../src/client/features/watchlist/StockFormModal.tsx), ketik 4 huruf ticker (misal `BBCA`) lalu klik tombol sinkronisasi untuk mengisi otomatis harga, fundamental, dan **seluruh 19 metrik FQS lanjutan** (terjaga saat disimpan) dari TradingView (dengan fallback otomatis ke katalog D1 `idx_stocks`).
- Kamu juga bisa klik tombol **Sync Semua** (`POST /api/v1/watchlist/sync-all`) untuk menyegarkan semua saham pribadimu sekaligus.

---

## 5. Modul 3: Detail Saham 4 Tab (`/stocks/:ticker` & `/watchlist/:id`)

Mengklik saham dari *Screener* atau *Watchlist* langsung membuka [`StockDetailPage.tsx`](../../src/client/features/watchlist/StockDetailPage.tsx) di `/stocks/:ticker` secara instan dari Edge snapshot (**0 penulisan D1 saat baca**). Catatan pribadi di D1 (`POST /api/v1/watchlist/ensure`) baru dibuat otomatis saat user benar-benar menyimpan asumsi, mencatat posisi/catatan, atau menyegarkan data tunggal. Rute lama `/watchlist/:id` tetap didukung penuh.

Konten ditata rapi dalam **4 Tab**:
1. **Ringkasan:** Kartu keputusan cepat (Status Valuasi, MoS %, Grade FQS, Sinyal Teknikal, Rentang Harga Wajar Konservatif/Moderat/Optimistis, Value Trap Shield, dan 1 strip Likuiditas tanpa duplikasi).
2. **Fundamental & Valuasi:** Rasio standar BEI (`PER`, `PBV`, `ROE`, `DER`, `Dividend Yield`, `PEG`, `EPS`, `BVPS`, `DPS`), simulasi *What-If* instan (`Target PER`, `Target PBV`, `Discount Rate`), dan rincian skor FQS 4 pilar + Piotroski + Altman Z.
3. **Teknikal & Performa:** Performa multi-periode vs IHSG (`Alpha` + tooltip), Trend & Momentum Score (`TMS`), `EMA20/50`, `SMA200`, `RSI 14`, `MACD`, `ADX 14`, `ATR 14`, dan Support/Resistance — semuanya dilokalkan lengkap dengan tooltip pemula `?`.
4. **Posisi & Catatan:** Editor riwayat beli multi-tranche (maks. 20 baris cicilan beli, 2 desimal), target harga beli, dan tesis investasi.

Header dilengkapi tombol **Kembali** dinamis, tombol **Simpan ke Watchlist**, **Refresh Live**, dan tombol langsung ke `/simulator?ticker=:ticker`.

---

## 6. Modul 4: Screener IHSG Terpadu (`/screener`)

[`RadarPage.tsx`](../../src/client/features/radar/RadarPage.tsx) menjadi satu-satunya pusat penyaringan ~900 saham IHSG (menggantikan duplikasi lama antara tab *Semua IHSG* dan *Radar*), langsung memanfaatkan Edge snapshot (`/api/v1/catalog/snapshot`) di sisi browser:

- **4 Kartu KPI Interaktif:** Total saham (dan jumlah yang punya FQS), jumlah **Prime Opportunity**, jumlah saham **Elite/Strong Quality (Grade S/A)**, dan jumlah **Undervalued**. Klik kartu langsung memfilter daftar.
- **5 Preset Sekali Klik dengan Penjelasan Ramah Pemula:**
  1. **Semua Saham:** Urut berdasarkan FQS tertinggi.
  2. **Prime Opportunity (Kualitas Lagi Diskon):** `MoS ≥ 20%`, `FQS ≥ 76`, `Profitabilitas ≥ 65`, `Kesehatan ≥ 60`, `ADTV ≥ Rp 1 M`, bebas *High-Risk Trap*, urut `QARP terbaik`.
  3. **Compounders (Compounder Stabil):** `FQS ≥ 82`, `Profitabilitas ≥ 75`, `Pertumbuhan ≥ 65`, `Arus Kas ≥ 70`, `ADTV ≥ Rp 1 M`, bebas trap.
  4. **Fortress Cash (Kas Kuat):** `MoS ≥ 15%`, `Kesehatan ≥ 80`, `Arus Kas ≥ 80`, `ADTV ≥ Rp 1 M`, bebas trap.
  5. **GARP (Tumbuh & Diskon):** `MoS ≥ 15%`, `Pertumbuhan ≥ 75`, `Profitabilitas ≥ 60`, `ADTV ≥ Rp 1 M`, bebas trap.
- **Filter Lanjutan (Bisa Dilipat):** Filter angka minimum untuk masing-masing 4 pilar, `minFqs`, `minMos`, `minAdtvBillion`, dan `minPiotroski` (`0–9`).
- **Modal X-Ray Cepat & Aksi Instan:** Bedah 4 pilar kualitas tanpa pindah halaman, tambah ke Watchlist, buka `/stocks/:ticker` secara instan, atau lompat ke `/simulator?ticker=:ticker`.

---

## 7. Modul 5: Simulator IDX Universal (`/simulator`)

[`SimulatorPage.tsx`](../../src/client/features/simulator/SimulatorPage.tsx) dilengkapi **pemilih saham universal** (Portofolio + seluruh ~900 saham IHSG, mendukung `?ticker=` dan `?stockId=`) sehingga pemula bisa langsung menyimulasikan saham apa pun tanpa harus memilikinya terlebih dahulu, disertai laci pengaturan Fee Beli (`0,15%`), Fee Jual (`0,25%`), dan opsi Bea Materai (`Rp 10.000` jika `> Rp 10 juta`) yang dapat dilipat. Input harga dilengkapi tombol `+ / -` yang otomatis loncat sesuai **5 fraksi harga resmi BEI**.

1. **Tab Average Down (Forward):** Masukkan hingga 5 rencana beli tambahan. Menampilkan rata-rata murni, rata-rata efektif (termasuk fee beli), **BEP Riil sesuai Fraksi BEI**, perbandingan % kenaikan menuju BEP sebelum vs sesudah average down, proyeksi profit bersih, dan peringatan jika harga beli di atas Harga Wajar atau justru *average up*.
2. **Tab Pyramiding Buy:** Masukkan total uang tunai yang siap dipakai, harga acuan, jarak diskon antar tahap (`1%–30%`), dan strategi (`20/30/50`, `33/33/34`, `15/35/50`). Sistem membagi otomatis menjadi 3 order limit sesuai fraksi BEI lengkap dengan sisa kas (*idle cash*).
3. **Tab Take-Profit Ladder:** Rencanakan penjualan bertahap hingga 5 level. Tersedia tombol **Auto-Isi dari Harga Wajar** (memecah lot 30%/40%/30% pada harga Konservatif, Moderat, Optimistis). Menampilkan sisa modal belum kembali dan lencana **100% Free-Ride** jika modal awal sudah balik seluruhnya.
4. **Tab Goal-Seek:** Tentukan harga rata-rata impian (`harga beli rencana < target avg < avg saat ini`), sistem langsung menghitung berapa lot tepat (`Math.ceil`) dan total dana yang dibutuhkan.

---

## 8. Fitur Kenyamanan Pengguna (UX)

- **Format Angka ala Stockbit:** Pemisah ribuan koma dan desimal titik (`Rp 4,825.67`), tapi pintar membaca *copy-paste* format Indonesia (`4.825,67`) maupun Stockbit (`4,825.67`).
- **Tooltip Glosarium Pemula:** Istilah seperti *Margin of Safety*, *Fair Value*, *Bea Materai*, dan *Piotroski F-Score* dilengkapi tombol info penjelasan singkat dalam Bahasa Indonesia/Inggris.
- **Ramah Layar HP:** Tabel otomatis berubah menjadi kartu ringkas di layar kecil tanpa perlu geser kiri-kanan.
