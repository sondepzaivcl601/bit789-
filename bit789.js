const express = require('express');

const SOURCE = 'https://level-subsidiaries-respect-suggest.trycloudflare.com/api/tx';
const PORT = process.env.PORT || 3000;
const REFRESH_MS = 5000;
const HISTORY_LIMIT = 20;

let cache = { latest: null, history: [] };
let lastError = null;

function pick(obj, keys) {
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null) return obj[k];
  }
  return null;
}

function toSession(item) {
  if (!item || typeof item !== 'object') return null;

  let x1 = pick(item, ['xuc_xac_1', 'xuc_xac1', 'dice1', 'xx1', 'd1']);
  let x2 = pick(item, ['xuc_xac_2', 'xuc_xac2', 'dice2', 'xx2', 'd2']);
  let x3 = pick(item, ['xuc_xac_3', 'xuc_xac3', 'dice3', 'xx3', 'd3']);
  if (x1 === null || x3 === null) {
    const ds = pick(item, ['dices', 'dice', 'xuc_xac']);
    if (Array.isArray(ds) && ds.length >= 3) {
      if (x1 === null) x1 = ds[0];
      if (x2 === null) x2 = ds[1];
      if (x3 === null) x3 = ds[2];
    }
  }

  const tong = pick(item, ['tong', 'total', 'sum', 'point', 'dice_sum']);
  const phien = pick(item, ['phien', 'id', 'session', 'session_id', 'game_id']);
  const ketQua = pick(item, ['ket_qua', 'result', 'ketQua', 'resultTruyenThong']);
  const updateAt = pick(item, ['update_at', 'created_at', 'CreatedDate', 'time', 'thoi_gian']);

  return {
    phien,
    xuc_xac_1: x1,
    xuc_xac_2: x2,
    xuc_xac_3: x3,
    tong: tong !== null ? tong : (Number(x1 || 0) + Number(x2 || 0) + Number(x3 || 0)),
    ket_qua: ketQua,
    update_at: updateAt
  };
}

// Tim list sau: mang thuần, hoac data/list/history/items/result/results, hoac data.*
function extractSessions(json) {
  if (Array.isArray(json)) return json.map(toSession).filter(Boolean);
  if (json && typeof json === 'object') {
    for (const key of ['data', 'list', 'history', 'items', 'result', 'results']) {
      if (Array.isArray(json[key])) return json[key].map(toSession).filter(Boolean);
    }
    if (json.data && typeof json.data === 'object') {
      for (const key of ['list', 'history', 'items', 'result', 'results']) {
        if (Array.isArray(json.data[key])) return json.data[key].map(toSession).filter(Boolean);
      }
    }
    if (json.phien != null || json.id != null) {
      const s = toSession(json);
      return s ? [s] : [];
    }
  }
  return [];
}

async function fetchData() {
  const res = await fetch(SOURCE, {
    headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0' }
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  const sessions = extractSessions(json);
  if (!sessions.length) throw new Error('Khong doc duoc response');
  return sessions;
}

async function refresh() {
  try {
    const sessions = await fetchData();
    lastError = null;

    // Neu API tra ve nhieu phien -> thay toan bo history (moi nhat truoc)
    if (sessions.length > 1) {
      // sap xep giam dan theo phien neu phien la so
      const sorted = sessions.slice().sort((a, b) => {
        const na = Number(a.phien), nb = Number(b.phien);
        if (!isNaN(na) && !isNaN(nb)) return nb - na;
        return 0;
      });
      cache.history = sorted.slice(0, HISTORY_LIMIT);
    } else {
      // Chi 1 phien -> tich luy
      for (const s of sessions) {
        if (s.phien == null) continue;
        if (!cache.history.some((x) => x.phien === s.phien)) {
          cache.history.unshift(s);
          if (cache.history.length > HISTORY_LIMIT) {
            cache.history = cache.history.slice(0, HISTORY_LIMIT);
          }
        }
      }
    }
    cache.latest = cache.history[0] || null;

    console.log(`[${new Date().toISOString()}] bit789 phien ${cache.latest?.phien} - history=${cache.history.length}`);
  } catch (e) {
    lastError = e.message;
    console.error('Refresh loi:', e.message);
  }
}

const app = express();

app.get('/api/bit789', (req, res) => {
  if (!cache.latest) return res.status(503).json({ error: 'Chua co du lieu', detail: lastError });
  res.json(cache.latest);
});

app.get('/api/bit789/history', (req, res) => {
  if (!cache.history.length) return res.status(503).json({ error: 'Chua co du lieu', detail: lastError });
  res.json(cache.history);
});

app.get('/api/bit789/health', (req, res) => {
  res.json({
    ok: !!cache.latest,
    lastError,
    phien: cache.latest?.phien ?? null,
    historyCount: cache.history.length
  });
});

app.listen(PORT, () => {
  console.log(`Bit789 API chay tai http://localhost:${PORT}/api/bit789`);
  refresh();
  setInterval(refresh, REFRESH_MS);
});
