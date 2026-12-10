import JSZip from 'jszip';
import mammoth from 'mammoth';

const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

function getMimeFromFilename(path) {
  const lower = String(path || '').toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  return 'application/octet-stream';
}

function normalizeZipPath(baseDir, target) {
  const raw = String(target || '').replace(/\\/g, '/');
  if (!raw) return '';
  if (raw.startsWith('/')) return raw.slice(1);
  const parts = `${baseDir}/${raw}`.split('/');
  const resolved = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      resolved.pop();
    } else {
      resolved.push(part);
    }
  }
  return resolved.join('/');
}

function extractParagraphText(pNode) {
  const tNodes = Array.from(pNode.getElementsByTagNameNS('*', 't'));
  const text = tNodes.map((n) => n.textContent || '').join('').trim();
  const pPr = pNode.getElementsByTagNameNS('*', 'pPr')[0];
  const hasBuNone = pPr ? pPr.getElementsByTagNameNS('*', 'buNone').length > 0 : false;
  const hasBullet =
    !hasBuNone &&
    Boolean(
      pPr &&
        (pPr.getAttribute('lvl') !== null ||
          pPr.getElementsByTagNameNS('*', 'buChar').length > 0 ||
          pPr.getElementsByTagNameNS('*', 'buAutoNum').length > 0)
    );
  return { text, isBullet: hasBullet };
}

function parseRelsMap(relsXmlText) {
  const map = new Map();
  if (!relsXmlText) return map;
  const doc = new DOMParser().parseFromString(relsXmlText, 'application/xml');
  const rels = Array.from(doc.getElementsByTagNameNS('*', 'Relationship'));
  for (const rel of rels) {
    const id = rel.getAttribute('Id') || '';
    const type = rel.getAttribute('Type') || '';
    const target = rel.getAttribute('Target') || '';
    if (id && target) {
      map.set(id, { type, target });
    }
  }
  return map;
}

export async function parsePptxArrayBuffer(arrayBuffer) {
  const zip = await JSZip.loadAsync(arrayBuffer);
  const slideEntries = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const numA = Number(a.match(/slide(\d+)\.xml/i)?.[1] || 0);
      const numB = Number(b.match(/slide(\d+)\.xml/i)?.[1] || 0);
      return numA - numB;
    });

  const parser = new DOMParser();
  const objectUrls = [];
  const slides = [];

  for (let idx = 0; idx < slideEntries.length; idx += 1) {
    const slidePath = slideEntries[idx];
    const slideFile = zip.file(slidePath);
    if (!slideFile) continue;

    const xmlText = await slideFile.async('text');
    const doc = parser.parseFromString(xmlText, 'application/xml');

    const slideFileName = slidePath.split('/').pop();
    const relsPath = `ppt/slides/_rels/${slideFileName}.rels`;
    const relsFile = zip.file(relsPath);
    const relsText = relsFile ? await relsFile.async('text') : '';
    const relsMap = parseRelsMap(relsText);

    let title = '';
    const items = [];
    const shapes = Array.from(doc.getElementsByTagNameNS('*', 'sp'));

    for (const sp of shapes) {
      const ph = sp.getElementsByTagNameNS('*', 'ph')[0];
      const phType = String(ph?.getAttribute('type') || '').toLowerCase();
      if (phType === 'sldnum' || phType === 'ftr' || phType === 'dt') {
        continue;
      }

      const isTitlePlaceholder = phType === 'title' || phType === 'ctrtitle' || phType === 'subtitle';
      const txBody = sp.getElementsByTagNameNS('*', 'txBody')[0];
      if (!txBody) continue;

      const paragraphs = Array.from(txBody.getElementsByTagNameNS('*', 'p'));
      const shapeLines = [];
      for (const p of paragraphs) {
        const parsed = extractParagraphText(p);
        if (parsed.text) {
          shapeLines.push(parsed);
        }
      }

      if (shapeLines.length === 0) continue;

      if (!title && (phType === 'title' || phType === 'ctrtitle')) {
        title = shapeLines.map((l) => l.text).join(' ');
        continue;
      }

      if (isTitlePlaceholder && phType === 'subtitle') {
        for (const line of shapeLines) {
          items.push({ kind: 'subtitle', text: line.text });
        }
        continue;
      }

      for (const line of shapeLines) {
        items.push({
          kind: line.isBullet ? 'bullet' : 'paragraph',
          text: line.text,
        });
      }
    }

    const tables = [];
    const tblNodes = Array.from(doc.getElementsByTagNameNS('*', 'tbl'));
    for (const tbl of tblNodes) {
      const rows = [];
      const trNodes = Array.from(tbl.getElementsByTagNameNS('*', 'tr'));
      for (const tr of trNodes) {
        const cells = [];
        const tcNodes = Array.from(tr.getElementsByTagNameNS('*', 'tc'));
        for (const tc of tcNodes) {
          const pNodes = Array.from(tc.getElementsByTagNameNS('*', 'p'));
          const cellText = pNodes
            .map((p) => extractParagraphText(p).text)
            .filter(Boolean)
            .join(' ');
          cells.push(cellText);
        }
        if (cells.some(Boolean)) {
          rows.push(cells);
        }
      }
      if (rows.length > 0) {
        tables.push(rows);
      }
    }

    const images = [];
    const seenMediaPaths = new Set();
    const blips = Array.from(doc.getElementsByTagNameNS('*', 'blip'));
    for (const blip of blips) {
      const rId =
        blip.getAttributeNS(REL_NS, 'embed') ||
        blip.getAttribute('r:embed') ||
        blip.getAttribute('embed') ||
        '';
      const rel = relsMap.get(rId);
      if (!rel || !String(rel.type).toLowerCase().includes('image')) continue;
      const mediaPath = normalizeZipPath('ppt/slides', rel.target);
      if (!mediaPath || seenMediaPaths.has(mediaPath)) continue;
      const mediaFile = zip.file(mediaPath);
      if (!mediaFile) continue;
      seenMediaPaths.add(mediaPath);
      const mime = getMimeFromFilename(mediaPath);
      if (mime === 'application/octet-stream') continue;
      const rawBytes = await mediaFile.async('arraybuffer');
      const imgBlob = new Blob([rawBytes], { type: mime });
      const imgUrl = URL.createObjectURL(imgBlob);
      objectUrls.push(imgUrl);
      images.push({ url: imgUrl, name: mediaPath.split('/').pop() || 'slide-image' });
    }

    let notes = '';
    for (const rel of relsMap.values()) {
      if (!String(rel.type).toLowerCase().includes('notesslide')) continue;
      const notesPath = normalizeZipPath('ppt/slides', rel.target);
      const notesFile = zip.file(notesPath);
      if (!notesFile) continue;
      const notesXml = await notesFile.async('text');
      const notesDoc = parser.parseFromString(notesXml, 'application/xml');
      const notesShapes = Array.from(notesDoc.getElementsByTagNameNS('*', 'sp'));
      const noteLines = [];
      for (const nsp of notesShapes) {
        const nph = nsp.getElementsByTagNameNS('*', 'ph')[0];
        const nphType = String(nph?.getAttribute('type') || '').toLowerCase();
        if (nphType === 'sldnum' || nphType === 'sldimg') continue;
        const nTxBody = nsp.getElementsByTagNameNS('*', 'txBody')[0];
        if (!nTxBody) continue;
        const nParagraphs = Array.from(nTxBody.getElementsByTagNameNS('*', 'p'));
        for (const np of nParagraphs) {
          const parsed = extractParagraphText(np);
          if (parsed.text) noteLines.push(parsed.text);
        }
      }
      notes = noteLines.join('\n').trim();
      break;
    }

    if (!title && items.length > 0 && items[0].kind === 'paragraph') {
      title = items.shift().text;
    }

    slides.push({
      slideNumber: idx + 1,
      title,
      items,
      tables,
      images,
      notes,
    });
  }

  return { slides, objectUrls };
}

export async function parseDocxArrayBuffer(arrayBuffer) {
  const result = await mammoth.extractRawText({ arrayBuffer });
  return String(result?.value || '').trim();
}
