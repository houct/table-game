#!/usr/bin/env node
/**
 * 雙向同步腳本：puzzles/minigame-lab.json ⇄ docs/寶可夢全明星_牌組總表.xlsx
 * 用法：
 *   node scripts/sync-deck-excel.js export  （由 JSON 產生／更新 Excel 總表）
 *   node scripts/sync-deck-excel.js import  （由 Excel 總表將修改後的文字同步回 JSON，不破壞程式設定）
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { preparePokemonCards } = require('../pokemon-deck');

const ROOT = path.resolve(__dirname, '..');
const JSON_PATH = path.join(ROOT, 'puzzles', 'minigame-lab.json');
const XLSX_PATH = path.join(ROOT, 'docs', '寶可夢全明星_牌組總表.xlsx');

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function unescapeXml(str) {
  return String(str ?? '')
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');
}

// ===== 極簡純 Node ZIP 讀寫（零外部相依） =====
const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[i] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function makeZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { name, content } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const rawBuf = Buffer.from(content, 'utf8');
    const compressed = zlib.deflateRawSync(rawBuf);
    const crc = crc32(rawBuf);

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(rawBuf.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(local, 30);
    localParts.push(local, compressed);

    const central = Buffer.alloc(46 + nameBuf.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(rawBuf.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    nameBuf.copy(central, 46);
    centralParts.push(central);

    offset += local.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, centralDir, eocd]);
}

function readZip(buf) {
  const files = new Map();
  // 找到 EOCD
  let eocdPos = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdPos = i;
      break;
    }
  }
  if (eocdPos < 0) throw new Error('無效的 xlsx 檔案（找不到 ZIP 結構）');
  const cdOffset = buf.readUInt32LE(eocdPos + 16);
  const totalEntries = buf.readUInt16LE(eocdPos + 10);

  let pos = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) break;
    const method = buf.readUInt16LE(pos + 10);
    const compSize = buf.readUInt32LE(pos + 20);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localOffset = buf.readUInt32LE(pos + 42);
    const name = buf.toString('utf8', pos + 46, pos + 46 + nameLen);

    const lNameLen = buf.readUInt16LE(localOffset + 26);
    const lExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + lNameLen + lExtraLen;
    const compBuf = buf.subarray(dataStart, dataStart + compSize);
    const rawBuf = method === 8 ? zlib.inflateRawSync(compBuf) : compBuf;
    files.set(name, rawBuf.toString('utf8'));

    pos += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

// ===== 匯出 JSON → Excel =====
function exportToExcel() {
  const deck = JSON.parse(fs.readFileSync(JSON_PATH, 'utf8'));
  const strings = [];
  const stringMap = new Map();
  const sIdx = (val) => {
    const str = String(val ?? '');
    if (stringMap.has(str)) return stringMap.get(str);
    const idx = strings.length;
    strings.push(str);
    stringMap.set(str, idx);
    return idx;
  };

  const colLetter = (n) => String.fromCharCode(65 + n);

  function buildSheetXml(headers, rows, widths, lockedColCount = 0) {
    const rowXmls = [];
    rowXmls.push(
      `<row r="1" ht="26" customHeight="1">` +
        headers
          .map((h, ci) => `<c r="${colLetter(ci)}1" t="s" s="1"><v>${sIdx(h)}</v></c>`)
          .join('') +
        `</row>`
    );

    rows.forEach((row, ri) => {
      const rNum = ri + 2;
      rowXmls.push(
        `<row r="${rNum}">` +
          row
            .map((val, ci) => {
              const style = ci < lockedColCount ? 2 : 3;
              if (typeof val === 'number') {
                return `<c r="${colLetter(ci)}${rNum}" s="${style}"><v>${val}</v></c>`;
              }
              return `<c r="${colLetter(ci)}${rNum}" t="s" s="${style}"><v>${sIdx(val)}</v></c>`;
            })
            .join('') +
          `</row>`
      );
    });

    const colsXml = widths
      .map((w, i) => `    <col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
      .join('\n');

    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews>
    <sheetView workbookViewId="0">
      <pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>
    </sheetView>
  </sheetViews>
  <cols>
${colsXml}
  </cols>
  <sheetData>
${rowXmls.join('\n')}
  </sheetData>
</worksheet>`;
  }

  // 分頁 1：牌卡現況
  const cardHeaders = [
    'ID（勿改）',
    '類型/機關（勿改）',
    '失敗策略/CD（參考）',
    '機關標題',
    '原卡片簡短題目',
    '燈箱圖卡詳細規則',
    '所需提示 1',
    '所需提示 2',
    '主持人提示',
    '正式序號（自動）',
    '發行狀態（參考）',
  ];
  const { official, development } = preparePokemonCards(deck.cards || []);
  const cardRows = [...official, ...development.filter((c) => !c.cardNumber)].map((c) => {
    const policyDesc = `${c.wrongPolicy || 'immediate-reroll'} / 修正${c.maxRetries || 0}次 / CD ${c.wrongCooldownMs || 1800}ms`;
    const clues = Array.isArray(c.requiredClues) ? c.requiredClues : [];
    return [
      c.code,
      `${c.type || 'text'}${c.minigame ? ` / ${c.minigame}` : ''}`,
      policyDesc,
      c.title || '',
      c.puzzle || '',
      c.detailRule || '',
      clues[0] || '',
      clues[1] || '',
      c.hint || '',
      c.cardNumber || '',
      c.type === 'clue-only' ? '測試支援' : c.releaseStatus === 'draft' ? '開發中' : '正式',
    ];
  });
  const sheet1Xml = buildSheetXml(cardHeaders, cardRows, [12, 22, 28, 18, 34, 48, 42, 42, 34, 18, 18], 3);

  // 分頁 2：寶可夢隨機候選池
  const roleHeaders = ['編號（勿改）', '寶可夢名稱', '角色特色'];
  const roleRows = (deck.candidateRoles || []).map((r, i) => [i + 1, r.name || '', r.trait || '']);
  const sheet2Xml = buildSheetXml(roleHeaders, roleRows, [14, 18, 52], 1);

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="牌卡現況" sheetId="1" r:id="rId1"/>
    <sheet name="寶可夢候選池" sheetId="2" r:id="rId2"/>
  </sheets>
</workbook>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Microsoft JhengHei"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Microsoft JhengHei"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E293B"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="4">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
    <xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="top" wrapText="1"/></xf>
  </cellXfs>
</styleSheet>`;

  const sharedStringsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="${strings.length}" uniqueCount="${strings.length}">
${strings.map((s) => `  <si><t xml:space="preserve">${escapeXml(s)}</t></si>`).join('\n')}
</sst>`;

  const zipBuf = makeZip([
    { name: '[Content_Types].xml', content: contentTypesXml },
    { name: '_rels/.rels', content: relsXml },
    { name: 'xl/workbook.xml', content: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', content: workbookRelsXml },
    { name: 'xl/styles.xml', content: stylesXml },
    { name: 'xl/sharedStrings.xml', content: sharedStringsXml },
    { name: 'xl/worksheets/sheet1.xml', content: sheet1Xml },
    { name: 'xl/worksheets/sheet2.xml', content: sheet2Xml },
  ]);

  fs.writeFileSync(XLSX_PATH, zipBuf);
  console.log(`✅ 已匯出 Excel 總表：${XLSX_PATH}（牌卡 ${cardRows.length} 張、寶可夢候選池 ${roleRows.length} 隻）`);
}

// ===== 匯入 Excel → JSON（只更新文字欄位，保留程式設定） =====
function parseSharedStrings(xml) {
  if (!xml) return [];
  const res = [];
  const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let m;
  while ((m = siRegex.exec(xml)) !== null) {
    const inner = m[1];
    const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/g;
    let tm;
    let text = '';
    while ((tm = tRegex.exec(inner)) !== null) {
      text += unescapeXml(tm[1]);
    }
    res.push(text);
  }
  return res;
}

function parseSheetRows(xml, sharedStrings) {
  if (!xml) return [];
  const rows = [];
  const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rm;
  while ((rm = rowRegex.exec(xml)) !== null) {
    const rowObj = {};
    const cellRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
    let cm;
    while ((cm = cellRegex.exec(rm[1])) !== null) {
      const attrs = cm[1];
      const body = cm[2];
      const refMatch = attrs.match(/r="([A-Z]+)\d+"/);
      if (!refMatch) continue;
      const col = refMatch[1];
      const typeMatch = attrs.match(/t="([^"]+)"/);
      const type = typeMatch ? typeMatch[1] : '';

      let val = '';
      if (type === 's') {
        const vMatch = body.match(/<v>(\d+)<\/v>/);
        if (vMatch) val = sharedStrings[Number(vMatch[1])] ?? '';
      } else if (type === 'inlineStr') {
        const tMatch = body.match(/<t\b[^>]*>([\s\S]*?)<\/t>/);
        if (tMatch) val = unescapeXml(tMatch[1]);
      } else {
        const vMatch = body.match(/<v>([\s\S]*?)<\/v>/);
        if (vMatch) val = unescapeXml(vMatch[1]);
      }
      rowObj[col] = val;
    }
    rows.push(rowObj);
  }
  return rows;
}

function importFromExcel() {
  if (!fs.existsSync(XLSX_PATH)) {
    throw new Error(`找不到 Excel 檔案：${XLSX_PATH}`);
  }
  const files = readZip(fs.readFileSync(XLSX_PATH));
  const sharedStrings = parseSharedStrings(files.get('xl/sharedStrings.xml'));
  const cardRows = parseSheetRows(files.get('xl/worksheets/sheet1.xml'), sharedStrings).slice(1);
  const roleRows = parseSheetRows(files.get('xl/worksheets/sheet2.xml'), sharedStrings).slice(1);

  const deck = JSON.parse(fs.readFileSync(JSON_PATH, 'utf8'));
  const cardMap = new Map((deck.cards || []).map((c) => [c.code, c]));

  let updatedCards = 0;
  for (const r of cardRows) {
    const code = String(r.A || '').trim();
    if (!code || !cardMap.has(code)) continue;
    const card = cardMap.get(code);
    if (r.D !== undefined && String(r.D).trim()) card.title = String(r.D).trim();
    if (r.E !== undefined && String(r.E).trim()) card.puzzle = String(r.E).trim();
    if (r.F !== undefined) card.detailRule = String(r.F).trim();
    const clues = [r.G, r.H].map((x) => String(x || '').trim()).filter(Boolean);
    if (clues.length > 0) card.requiredClues = clues;
    if (r.I !== undefined) card.hint = String(r.I).trim();
    updatedCards += 1;
  }

  const nextRoles = [];
  for (const r of roleRows) {
    const name = String(r.B || '').trim();
    const trait = String(r.C || '').trim();
    if (name) nextRoles.push({ name, trait });
  }
  if (nextRoles.length > 0) {
    deck.candidateRoles = nextRoles;
  }

  fs.writeFileSync(JSON_PATH, JSON.stringify(deck, null, 2) + '\n', 'utf8');
  console.log(`✅ 已從 Excel 同步文字回 JSON：更新 ${updatedCards} 張牌卡、${nextRoles.length} 隻寶可夢候選池！`);
}

const cmd = (process.argv[2] || 'export').toLowerCase();
if (cmd === 'import') {
  importFromExcel();
} else {
  exportToExcel();
}
