# Three Game Rental (PWA + Supabase)

Aplikasi kasir rental PS dengan dua halaman: KARYAWAN dan OWNER.
Data tersimpan di database cloud (Supabase), jadi tetap ada saat ganti HP.

## Isi folder
- index.html      : login, otomatis diarahkan sesuai peran
- karyawan.html   : halaman karyawan (Kasir, Riwayat)
- owner.html      : halaman owner (Laporan, Kasir, Katalog, Biaya)
- css/style.css   : tampilan
- assets/        : logo Three Game untuk halaman login dan header
- js/config.js    : URL & key Supabase  <-- WAJIB DIISI
- js/core.js      : fungsi bersama (hitung biaya, kasir, cek login)
- js/karyawan.js, js/owner.js : isi tiap halaman
- sql/schema.sql  : tabel database + aturan akses
- manifest.json, sw.js, icons/ : agar bisa diinstal sebagai aplikasi

---------------------------------------------------------------
## LANGKAH 1 - Siapkan database (Supabase, gratis)
1. Buka supabase.com, daftar/login, klik "New project".
   Isi nama project dan password database (simpan), pilih region terdekat
   (Singapore), tunggu sampai project siap.
2. Menu kiri: SQL Editor > New query.
3. Buka file sql/schema.sql, salin SEMUA isinya, tempel, klik Run.
   Hasil yang benar: "Success. No rows returned".
   (Jika error "already exists", berarti sudah pernah dijalankan.)
4. Menu Authentication > Providers > Email: matikan "Confirm email"
   supaya akun bisa langsung dipakai tanpa verifikasi email.
5. Menu Authentication > Users > Add user > Create new user.
   Buat akun untuk owner dan tiap karyawan (email + password).
   Contoh: owner@threegame.com, budi@threegame.com
   (email tidak harus asli, tetapi harus diingat).

## LANGKAH 2 - Jadikan satu akun sebagai OWNER
Semua akun baru otomatis berperan "employee". Untuk owner:
1. SQL Editor > New query, jalankan (ganti dengan email akun owner):

   update public.profiles p
   set role='owner'
   from auth.users u
   where p.id=u.id and lower(u.email)=lower('owner@threegame.com');

2. Cek di Table Editor > profiles, kolom role harus "owner" dan ID-nya sama
   dengan UID akun di Authentication > Users. Authentication > Users hanya
   menampilkan akun login; role aplikasi disimpan di tabel public.profiles.

   Untuk memeriksa kecocokan akun dan role, jalankan:

   select u.email, u.id, p.role
   from auth.users u
   left join public.profiles p on p.id=u.id
   where lower(u.email)=lower('owner@threegame.com');

## LANGKAH 3 - Hubungkan aplikasi ke database
1. Di Supabase: Project Settings (ikon gerigi) > API.
2. Salin "Project URL" dan "anon public" key.
3. Buka js/config.js, ganti XXXX.supabase.co dan ANON_KEY:

   const CFG={url:'https://abcd1234.supabase.co',key:'eyJhbGci...'};

   Gunakan anon key, JANGAN service_role key.

## LANGKAH 4 - Coba di komputer (opsional)
Di folder ini jalankan salah satu:
   python -m http.server 8000
   atau: npx serve
Buka http://localhost:8000 di browser, lalu login.
Owner masuk ke owner.html, karyawan masuk ke karyawan.html.

## LANGKAH 5 - Online-kan (Netlify, gratis)
1. Buka app.netlify.com > Add new site > Deploy manually.
2. Drag & drop ISI folder ini (index.html, css, js, icons, dst.)
   ke area upload. Pastikan index.html berada di paling luar.
3. Setelah selesai kamu dapat alamat, mis. https://namamu.netlify.app
   (ubah nama di Site configuration > Change site name).
4. Buka alamat itu di HP, login, dan pastikan berfungsi.
   Setiap mengubah file, upload ulang dengan cara yang sama.

## LANGKAH 6A - Pasang di HP tanpa APK (paling mudah)
1. Buka alamat Netlify di Chrome Android.
2. Menu titik tiga > "Tambahkan ke layar utama" / "Instal aplikasi".
3. Ikon "Three Game" muncul di layar utama dan terbuka seperti aplikasi.

## LANGKAH 6B - Buat file APK
1. Buka pwabuilder.com, tempel alamat Netlify, klik Start.
2. Tunggu analisis selesai (manifest dan service worker harus terdeteksi).
3. Klik "Package for stores" > Android > Generate package.
4. Isi: Package ID (mis. com.threegame.rental), nama aplikasi, versi 1.
   Bagian "Signing key" pilih "Create new" lalu Generate.
5. Download zip hasilnya. SIMPAN file signing key (.keystore) dan
   passwordnya baik-baik; dibutuhkan untuk update aplikasi nanti.
6. Ekstrak zip, ambil file .apk (bukan .aab; .aab hanya untuk Play Store).
7. Kirim APK ke HP (WhatsApp/kabel/Drive), buka file, izinkan
   "Instal dari sumber tidak dikenal", lalu Instal.
8. Jika muncul peringatan Play Protect, pilih "Tetap instal".

Catatan: APK ini membuka situs Netlify, jadi saat kamu update file di
Netlify, aplikasi ikut ter-update tanpa membuat APK baru. Perlu internet.

---------------------------------------------------------------
## Cara pakai harian
Karyawan:
- Login > Kasir. Ketuk TV "Tersedia", pilih durasi (atau LOSS).
- Atur nama penjaga dan pilih shift Pagi atau Malam sebelum mulai; shift
  tersimpan sampai tombol "Selesaikan shift" ditekan. Logout/login atau berpindah perangkat tidak
  mengubah penjaga dan shift yang sedang aktif. Shift dapat diakhiri meski
  masih ada sesi rental yang berjalan. Saat sesi diselesaikan, transaksi
  dicatat ke shift terakhir petugas yang menekan tombol selesai.
- Kartu TV yang sedang digunakan menyediakan tombol cepat untuk tambah menu,
  membuka pembayaran menu/rental, dan menyelesaikan sesi. Jumlah menu yang
  diambil bisa diatur dari tampilan tambah menu. Tombol ubah waktu dan pindah TV
  tersedia terpisah dari aksi pembayaran. Rincian pembayaran menyediakan
  pilihan bayar rental atau bayar menu yang dipilih;
  nominal dihitung otomatis dan pembayaran tidak menutup sesi. Tombol selesai
  meminta metode pembayaran. Memindahkan sesi
  tidak mengubah waktu, pesanan, atau pembayaran yang sudah tercatat. Kartu
  sesi menampilkan durasi yang diambil serta waktu yang sudah dimainkan dalam
  jam dan menit.
- Tab Riwayat: hanya menampilkan rekap pemasukan transaksi selesai hari ini,
  dirinci per shift dan per transaksi, termasuk pesanan serta waktu mulai dan
  selesai bermain.
- Tab Biaya: hanya menampilkan catatan biaya hari ini, dikelompokkan per hari
  beserta totalnya. Karyawan hanya melihat biaya miliknya.
Owner:
- Laporan: pemasukan, pengeluaran, saldo, per petugas (hari/minggu/bulan),
  dan pencarian transaksi berdasarkan rentang tanggal.
- Katalog: daftar unit PS dan menu terpisah, bisa diedit atau dinonaktifkan.
  Foto unit dapat diganti; gambar otomatis diperkecil maksimal 640 piksel.
- Kasir: memantau TV dengan durasi yang paling dekat habis di urutan teratas,
  dilanjutkan sesi LOSS dan TV tersedia. Tekan kartu TV aktif untuk melihat
  rincian pesanan, waktu, pembayaran, dan sisa tagihan. Kartu TV juga
  menampilkan durasi yang diambil dan waktu yang sudah dimainkan. Owner tidak
  dapat memulai sesi atau melakukan transaksi dari sini.
- Laporan menampilkan pendapatan per shift dan dapat difilter berdasarkan nama
  penjaga untuk melihat pendapatan serta transaksi penjaga tersebut. Nama akun
  umum `user` dan Owner tidak ditampilkan sebagai penjaga.
  Laporan juga dapat menghapus transaksi yang tidak sesuai. Setiap transaksi
  menampilkan rincian pesanan serta waktu mulai dan selesai bermain.
- Biaya: lihat biaya owner dan karyawan dalam rekap harian beserta nama
  pencatat. Owner dapat mencari berdasarkan rentang tanggal, mencatat,
  mengubah, atau menghapus pengeluaran.
- Gaji: daftarkan nama karyawan sekali, lalu pilih nama tersebut saat mengisi
  gaji dan bonus manual untuk setiap tanggal kerja. Saldo per karyawan dan total
  yang belum dibayar akan terakumulasi, terpisah dari omzet. Centang tanggal
  kerja yang ingin dibayar lalu tekan “Sudah dibayar”; riwayat mencatat nama
  karyawan, tanggal pembayaran, dan tanggal kerja yang dipilih. Pembayaran
  otomatis ditambahkan sebagai pengeluaran Owner. Catatan yang belum dibayar
  dapat dihapus; saldo akan disesuaikan otomatis. Riwayat pembayaran juga dapat
  dihapus; pengeluaran terkait ikut dihapus dan tanggal kerjanya kembali
  berstatus belum dibayar.
Karyawan:
- Kasir: memulai sesi, mencatat menu, mengubah waktu, dan memproses pembayaran.
- Sesi berdurasi terurut dari yang paling dekat selesai; indikator berubah
  kuning saat sisa 5 menit dan merah saat sisa 1 menit atau waktu habis.
- Menu dapat dibayar per item; kelebihan pembayaran saat mengubah sesi ke LOSS
  menjadi kredit untuk mengurangi biaya berjalan.

## Migrasi fitur gaji
Untuk database yang sudah digunakan, buka `sql/payroll.sql`, salin seluruh
isinya ke Supabase SQL Editor, lalu klik Run. Script ini membuat daftar nama,
catatan gaji dan bonus harian, riwayat pembayaran, serta pengeluaran otomatis
untuk pembayaran gaji. Instalasi baru yang menjalankan `sql/schema.sql` sudah
menyertakan skema tersebut. Data dari versi penggajian sebelumnya tidak
dihapus, tetapi tidak lagi dipakai oleh fitur ini.

## Masalah umum
- Sebelum memakai fitur ubah waktu, foto unit, koreksi pesanan, pembayaran
  terpisah, shift penjaga yang tersimpan di database, dan hapus riwayat,
  jalankan migrasi berikut di
  Supabase SQL Editor:

  ```sql
  alter table public.sessions add column if not exists planned_end_at timestamptz;
  alter table public.sessions add column if not exists rental_paid int not null default 0;
  alter table public.sessions add column if not exists menu_paid int not null default 0;
  alter table public.sessions add column if not exists shift_name text;
  alter table public.units add column if not exists image_data text;
  create table if not exists public.staff_shifts(
    id bigint generated always as identity primary key,
    staff_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    guard_name text not null,
    shift_name text not null,
    started_at timestamptz not null default now(),
    ended_at timestamptz
  );
  create unique index if not exists one_open_shift_per_staff
    on public.staff_shifts(staff_id) where ended_at is null;
  alter table public.staff_shifts enable row level security;
  drop policy if exists staff_shifts_read_own on public.staff_shifts;
  create policy staff_shifts_read_own on public.staff_shifts for select to authenticated
    using(staff_id=auth.uid());
  drop policy if exists staff_shifts_insert_own on public.staff_shifts;
  create policy staff_shifts_insert_own on public.staff_shifts for insert to authenticated
    with check(staff_id=auth.uid());
  drop policy if exists staff_shifts_update_own on public.staff_shifts;
  create policy staff_shifts_update_own on public.staff_shifts for update to authenticated
    using(staff_id=auth.uid()) with check(staff_id=auth.uid());
  grant select, insert, update on public.staff_shifts to authenticated;
  grant usage, select on sequence public.staff_shifts_id_seq to authenticated;
  create or replace function public.return_stock(pid bigint, q integer)
  returns void language sql security definer set search_path=public as $$
    update public.products set stock=stock+q
    where id=pid and stock is not null and q>0
  $$;
  grant execute on function public.return_stock(bigint, integer) to authenticated;
  grant delete on public.sessions to authenticated;
  grant update, delete on public.expenses to authenticated;
  alter table public.expenses add column if not exists created_by uuid references public.profiles(id) default auth.uid();
  alter table public.expenses alter column created_by set default auth.uid();
  drop policy if exists expense_read_own on public.expenses;
  create policy expense_read_own on public.expenses for select to authenticated using(created_by=auth.uid());
  drop policy if exists expense_insert_own on public.expenses;
  create policy expense_insert_own on public.expenses for insert to authenticated
    with check(created_by=auth.uid() and exists(select 1 from public.profiles where id=auth.uid() and role='employee'));
  ```

  Pencatat baru otomatis diambil dari akun yang sedang masuk. Owner dapat
  melihat semua biaya, sementara karyawan hanya dapat melihat biaya miliknya.
  Sesi login disimpan dan diperbarui otomatis selama pengguna belum logout;
  batas sesi tidak aktif yang ditetapkan pada pengaturan Authentication
  Supabase tetap berlaku.

- "Email atau password salah": cek akun di Authentication > Users.
- Layar putih / tidak mau login: js/config.js belum diisi benar.
- "permission denied for table profiles": jalankan perintah GRANT berikut di
  Supabase SQL Editor. Policy RLS tidak otomatis memberi izin SQL untuk tabel.

  ```sql
  grant usage on schema public to authenticated;
  grant select on public.profiles, public.units, public.products, public.sessions, public.expenses to authenticated;
  grant insert, update on public.units, public.products, public.sessions to authenticated;
  grant delete on public.sessions to authenticated;
  grant insert on public.expenses to authenticated;
  grant update, delete on public.expenses to authenticated;
  grant usage, select on sequence public.units_id_seq, public.products_id_seq, public.sessions_id_seq, public.expenses_id_seq to authenticated;
  grant execute on function public.is_owner() to authenticated;
  grant execute on function public.take_stock(bigint, integer) to authenticated;
  ```

- Owner masuk sebagai karyawan atau tidak masuk halaman owner: pastikan role
  pada public.profiles bernilai "owner" dan ID profil cocok dengan UID akun
  Authentication > Users (Langkah 2). Halaman login sekarang menampilkan
  pesan jika profil tidak ditemukan atau role tidak valid.
- Data tidak muncul / gagal simpan: schema.sql belum dijalankan penuh.
- Tampilan tidak berubah setelah update: tutup lalu buka ulang aplikasi
  (cache), atau hapus data situs di Chrome.
- Lupa password karyawan: Authentication > Users > ubah password.
