// MOCK layanan scan benda kelompok Dita, mengikuti DRAF kontrak contracts/scan-dita.draft.yaml.
// Dipakai selama API asli belum tersedia (SCAN_BASE_URL kosong). Data di bawah adalah data contoh.
const OBJECTS = {
  lingkaran: [
    { name: 'Roda sepeda', hint: 'Jari-jari roda sama panjang dari pusat ke tepi.' },
    { name: 'Jam dinding', hint: 'Jarum jam berputar mengelilingi titik pusat.' },
    { name: 'Tutup panci', hint: 'Coba ukur diameternya, lalu hitung kelilingnya.' },
  ],
  batik: [
    { name: 'Canting', hint: 'Alat untuk menorehkan malam cair pada kain.' },
    { name: 'Kain batik di lemari', hint: 'Perhatikan motifnya: berulang atau tidak?' },
  ],
  kimia: [
    { name: 'Cuka dapur', hint: 'Bersifat asam; bereaksi dengan soda kue.' },
    { name: 'Soda kue', hint: 'Bersifat basa; menghasilkan gelembung gas saat dicampur cuka.' },
  ],
  eksperimen: [
    { name: 'Minyak goreng & air', hint: 'Keduanya tidak bercampur karena massa jenis dan sifatnya berbeda.' },
    { name: 'Es batu', hint: 'Contoh perubahan wujud padat ke cair.' },
  ],
  banjir: [
    { name: 'Selokan depan rumah', hint: 'Saluran yang tersumbat sampah memperbesar risiko banjir.' },
    { name: 'Tas siaga bencana', hint: 'Isi dengan dokumen penting, senter, obat, dan air minum.' },
  ],
};

const TRENDING = [
  { name: 'Canting', concept: 'batik', scans: 42 },
  { name: 'Cuka dapur', concept: 'kimia', scans: 35 },
  { name: 'Roda sepeda', concept: 'lingkaran', scans: 31 },
  { name: 'Selokan depan rumah', concept: 'banjir', scans: 18 },
];

function objectsFor(concept) {
  const key = String(concept || '').toLowerCase();
  return OBJECTS[key] ? { concept: key, objects: OBJECTS[key] } : null;
}

function trending(limit = 5) {
  return { data: TRENDING.slice(0, limit) };
}

module.exports = { objectsFor, trending };
