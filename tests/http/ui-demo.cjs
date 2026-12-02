/** Uji HTTP mode demo: build produksi tanpa MODE_DEMO tidak boleh menampilkan masuk cepat / sandi contoh. */
const { klien, pencatat } = require("./_klien.cjs");
const { cek, selesai } = pencatat();

(async () => {
  const k = klien();
  const r = await k.req("/login");
  cek(r.status === 200 && !r.html.includes("Masuk cepat") && !r.html.includes("Rahasia#2026Dev"), "produksi: panel akun demo & sandi contoh tidak tampil");
  cek(!/name="nrp" value="kanit"/.test(r.mentah), "produksi: tidak ada tombol masuk sekali klik");
  selesai();
})();
