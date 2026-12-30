'use strict';
// Schreibt eine echte Excel-Datei (.xlsx) ohne fremde Bibliothek. blaetter: [{name, breiten, zeilen}], Zelle: Text, Zahl, null oder {w, s}
const Excel = (() => {
  const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = b => { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
  function zip(dateien) {
    const teile = [], verz = [], t = new Date(), txt = new TextEncoder();
    const zeit = t.getHours() << 11 | t.getMinutes() << 5 | t.getSeconds() >> 1, tag = t.getFullYear() - 1980 << 9 | t.getMonth() + 1 << 5 | t.getDate();
    let ort = 0;
    for (const [name, inhalt] of dateien) {
      const n = txt.encode(name), d = txt.encode(inhalt), kopf = new DataView(new ArrayBuffer(30)), v = new DataView(new ArrayBuffer(46)), c = crc(d);
      const feld = (z, o) => { z.setUint16(o, 20, true); z.setUint16(o + 2, 0x800, true); z.setUint16(o + 6, zeit, true); z.setUint16(o + 8, tag, true); z.setUint32(o + 10, c, true); z.setUint32(o + 14, d.length, true); z.setUint32(o + 18, d.length, true); z.setUint16(o + 22, n.length, true); };
      kopf.setUint32(0, 0x04034b50, true); feld(kopf, 4);
      v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); feld(v, 6); v.setUint32(42, ort, true);
      teile.push(kopf, n, d); verz.push(v, n);
      ort += 30 + n.length + d.length;
    }
    const laenge = verz.reduce((s, x) => s + x.byteLength, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, dateien.length, true); e.setUint16(10, dateien.length, true); e.setUint32(12, laenge, true); e.setUint32(16, ort, true);
    return new Blob([...teile, ...verz, e], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  const x = s => String(s).replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const spalte = n => (n > 25 ? spalte(Math.floor(n / 26) - 1) : '') + String.fromCharCode(65 + n % 26);
  // Formate: 0 Text, 1 Kopfzeile, 2 zwei Nachkommastellen, 3 Prozent, 4 Koordinate, 5 Titel, 6 Umbruch, 7 eine Nachkommastelle
  const STILE = `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="0.000000"/><numFmt numFmtId="165" formatCode="0.0"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF17402F"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="8"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="2" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="10" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`;
  const KOPF = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'http://schemas.openxmlformats.org/';
  function blatt(b) {
    const zeilen = b.zeilen.map((z, i) => `<row r="${i + 1}">` + z.map((c, j) => {
      if (c == null || c === '') return '';
      const { w, s } = typeof c === 'object' ? c : { w: c, s: 0 }, o = `r="${spalte(j)}${i + 1}"${s ? ` s="${s}"` : ''}`;
      if (w == null || w === '') return '';
      return typeof w === 'number' ? Number.isFinite(w) ? `<c ${o}><v>${w}</v></c>` : '' : `<c ${o} t="inlineStr"><is><t xml:space="preserve">${x(w)}</t></is></c>`;
    }).join('') + '</row>').join('');
    const breit = Math.max(1, ...b.zeilen.map(z => z.length)), k = b.kopfzeile;
    return `${KOPF}<worksheet xmlns="${NS}spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0">${k ? `<pane ySplit="${k}" topLeftCell="A${k + 1}" activePane="bottomLeft" state="frozen"/>` : ''}</sheetView></sheetViews><cols>${Array.from({ length: breit }, (_, i) => `<col min="${i + 1}" max="${i + 1}" width="${b.breiten?.[i] || 11}" customWidth="1"/>`).join('')}</cols><sheetData>${zeilen}</sheetData>${k && b.zeilen.length > k ? `<autoFilter ref="A${k}:${spalte(b.zeilen[k - 1].length - 1)}${b.zeilen.length}"/>` : ''}</worksheet>`;
  }
  return blaetter => zip([
    ['[Content_Types].xml', `${KOPF}<Types xmlns="${NS}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${blaetter.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${KOPF}<Relationships xmlns="${NS}package/2006/relationships"><Relationship Id="rId1" Type="${NS}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${KOPF}<workbook xmlns="${NS}spreadsheetml/2006/main" xmlns:r="${NS}officeDocument/2006/relationships"><sheets>${blaetter.map((b, i) => `<sheet name="${x(b.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${KOPF}<Relationships xmlns="${NS}package/2006/relationships">${blaetter.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${NS}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${blaetter.length + 1}" Type="${NS}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', KOPF + STILE],
    ...blaetter.map((b, i) => [`xl/worksheets/sheet${i + 1}.xml`, blatt(b)])
  ]);
})();
