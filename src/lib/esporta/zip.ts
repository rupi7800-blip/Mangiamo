/** Archivio ZIP senza compressione (basta per Word ed Excel, che sono archivi ZIP di file XML). */
const TABELLA = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();

export function crc32(dati: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < dati.length; i++) c = TABELLA[(c ^ dati[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export type FileZip = { nome: string; dati: Uint8Array };

export function creaZip(file: FileZip[]): Uint8Array {
  const enc = new TextEncoder();
  const locali: Uint8Array[] = [], centrali: Uint8Array[] = [];
  let offset = 0;
  // Data e ora fisse (1 gennaio 2026, mezzanotte): il file è identico a ogni esportazione.
  const ORA = 0, DATA = ((2026 - 1980) << 9) | (1 << 5) | 1;
  for (const f of file) {
    const nome = enc.encode(f.nome), crc = crc32(f.dati), n = f.dati.length;
    const loc = new DataView(new ArrayBuffer(30));
    loc.setUint32(0, 0x04034b50, true); loc.setUint16(4, 20, true); loc.setUint16(6, 0x0800, true); loc.setUint16(8, 0, true);
    loc.setUint16(10, ORA, true); loc.setUint16(12, DATA, true); loc.setUint32(14, crc, true);
    loc.setUint32(18, n, true); loc.setUint32(22, n, true); loc.setUint16(26, nome.length, true); loc.setUint16(28, 0, true);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true); cen.setUint16(8, 0x0800, true);
    cen.setUint16(10, 0, true); cen.setUint16(12, ORA, true); cen.setUint16(14, DATA, true); cen.setUint32(16, crc, true);
    cen.setUint32(20, n, true); cen.setUint32(24, n, true); cen.setUint16(28, nome.length, true);
    cen.setUint32(42, offset, true);
    locali.push(new Uint8Array(loc.buffer), nome, f.dati);
    centrali.push(new Uint8Array(cen.buffer), nome);
    offset += 30 + nome.length + n;
  }
  const dimCentrale = centrali.reduce((a, p) => a + p.length, 0);
  const fine = new DataView(new ArrayBuffer(22));
  fine.setUint32(0, 0x06054b50, true); fine.setUint16(8, file.length, true); fine.setUint16(10, file.length, true);
  fine.setUint32(12, dimCentrale, true); fine.setUint32(16, offset, true);
  const parti = [...locali, ...centrali, new Uint8Array(fine.buffer)];
  const out = new Uint8Array(parti.reduce((a, p) => a + p.length, 0));
  let pos = 0;
  for (const p of parti) { out.set(p, pos); pos += p.length; }
  return out;
}
