'use strict';

const STORAGE_KEY = 'inventory_pwa_v1';
const TYPE_LABEL = { in: '入库', out: '出库', check: '盘点', set: '库存调整' };

let state = loadState();
let currentTab = 'home';
let detailItemId = null;
let search = '';
let outSearch = '';
let txnFilter = 'all';

const TITLES = { home: '库存管理', stock: '入库', out: '出库', inv: '当前库存', more: '备份', txn: '流水记录' };

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p && Array.isArray(p.items)) {
        if (!Array.isArray(p.txns)) p.txns = [];
        return p;
      }
    }
  } catch (e) { }
  return { items: [], txns: [] };
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    alert('保存失败：浏览器存储空间可能不足');
  }
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function fmt(n) {
  const v = Math.round(Number(n) * 1000) / 1000;
  return Number.isFinite(v) ? String(v) : '0';
}

function pad(n) { return n < 10 ? '0' + n : '' + n; }

function fmtDate(ts) {
  const d = new Date(ts);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
    ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function toLocalInput(ts) {
  const d = new Date(ts);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
    'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function byId(id) { return state.items.find((x) => x.id === id); }

function itemHtml(it) {
  const cls = it.stock <= 0 ? 'bad' : 'ok';
  return '<div class="card">' +
    '<div class="item-head">' +
      '<div>' +
        '<div class="item-name">' + esc(it.name) + '</div>' +
        '<div class="item-sub">' + esc(it.spec || '—') + ' · ' + esc(it.unit || '') + '</div>' +
      '</div>' +
      '<div class="stock ' + cls + '">' + fmt(it.stock) + '<span>' + esc(it.unit || '') + '</span></div>' +
    '</div>' +
    '<div class="item-actions">' +
      '<button class="btn sm" data-act="in" data-id="' + it.id + '">入库</button>' +
      '<button class="btn sm ghost" data-act="edit" data-id="' + it.id + '">编辑</button>' +
      '<button class="btn sm danger" data-act="delete" data-id="' + it.id + '">删除</button>' +
    '</div>' +
  '</div>';
}

function renderHome(view) {
  view.innerHTML =
    '<div class="summary">共 <b>' + state.items.length + '</b> 种商品</div>' +
    '<div class="home-grid">' +
      '<button class="tile in" data-goto="stock"><span class="ico">📥</span>入库</button>' +
      '<button class="tile out" data-goto="out"><span class="ico">📤</span>出库</button>' +
      '<button class="tile inv" data-goto="inv"><span class="ico">📦</span>当前库存</button>' +
      '<button class="tile backup" data-goto="more"><span class="ico">💾</span>备份（导出 Excel）</button>' +
    '</div>' +
    '<div class="credit">' +
      '<div>周云野出入库软件</div>' +
      '<div class="warn-line">⚠️不能清除浏览器缓存！！！</div>' +
      '<div class="warn-line">⚠️换新手机一定得导出备份JSON</div>' +
    '</div>';
}

function renderOut(view) {
  view.innerHTML =
    '<div class="summary">选择商品，点“出库”</div>' +
    '<div class="toolbar">' +
      '<input id="outSearch" type="search" placeholder="搜索品名 / 规格" value="' + esc(outSearch) + '">' +
    '</div>' +
    '<div id="outList"></div>';
  const s = document.getElementById('outSearch');
  if (s) s.addEventListener('input', (e) => { outSearch = e.target.value; renderOutList(); });
  renderOutList();
}

function renderOutList() {
  const box = document.getElementById('outList');
  if (!box) return;
  const q = outSearch.trim().toLowerCase();
  let list = state.items;
  if (q) {
    list = list.filter((it) => ((it.name || '') + ' ' + (it.spec || '')).toLowerCase().indexOf(q) >= 0);
  }
  if (!list.length) {
    box.innerHTML = '<div class="empty">' +
      (state.items.length ? '没有匹配的商品' : '还没有商品，请先在“入库”里添加') + '</div>';
    return;
  }
  box.innerHTML = list.map((it) => {
    const cls = it.stock <= 0 ? 'bad' : 'ok';
    return '<div class="card">' +
      '<div class="item-head">' +
        '<div><div class="item-name">' + esc(it.name) + '</div>' +
        '<div class="item-sub">' + esc(it.spec || '—') + ' · 库存 ' + fmt(it.stock) + ' ' + esc(it.unit || '') + '</div></div>' +
        '<div class="stock ' + cls + '">' + fmt(it.stock) + '<span>' + esc(it.unit || '') + '</span></div>' +
      '</div>' +
      '<div class="item-actions"><button class="btn sm" data-act="out" data-id="' + it.id + '">出库</button></div>' +
    '</div>';
  }).join('');
}

function renderInventory(view) {
  const inStock = state.items.filter((it) => it.stock > 0);
  const total = state.items.reduce((s, it) => s + (Number(it.stock) || 0), 0);
  view.innerHTML =
    '<div class="summary">共 <b>' + state.items.length + '</b> 种 · 在库 <b>' + inStock.length +
      '</b> 种 · 总库存 <b>' + fmt(total) + '</b></div>' +
    '<div id="invList"></div>';
  renderInventoryList();
}

function renderInventoryList() {
  const box = document.getElementById('invList');
  if (!box) return;
  if (!state.items.length) {
    box.innerHTML = '<div class="empty">还没有商品，请先在“入库”里添加</div>';
    return;
  }
  const list = state.items.slice().sort((a, b) => (b.stock || 0) - (a.stock || 0));
  box.innerHTML = list.map((it) => {
    const cls = it.stock <= 0 ? 'bad' : 'ok';
    return '<div class="card item-click" data-act="detail" data-id="' + it.id + '">' +
      '<div class="item-head">' +
        '<div><div class="item-name">' + esc(it.name) + '</div>' +
        '<div class="item-sub">' + esc(it.spec || '—') + ' · ' + esc(it.unit || '') + '</div></div>' +
        '<div class="stock ' + cls + '">' + fmt(it.stock) + '<span>' + esc(it.unit || '') + '</span></div>' +
      '</div>' +
    '</div>';
  }).join('');
}

function renderItemDetail(view, it) {
  const list = state.txns.filter((t) => t.itemId === it.id).slice().reverse();
  const cls = it.stock <= 0 ? 'bad' : 'ok';
  let html =
    '<div class="card">' +
      '<div class="item-head">' +
        '<div><div class="item-name">' + esc(it.name) + '</div>' +
        '<div class="item-sub">' + esc(it.spec || '—') + ' · ' + esc(it.unit || '') + '</div></div>' +
        '<div class="stock ' + cls + '">' + fmt(it.stock) + '<span>' + esc(it.unit || '') + '</span></div>' +
      '</div>' +
    '</div>' +
    '<div class="hint">共 ' + list.length + ' 条进出记录（最新在前）</div>';
  if (!list.length) {
    html += '<div class="empty">暂无记录</div>';
  } else {
    html += list.map((t) => {
      const sign = t.qty > 0 ? '+' : '';
      return '<div class="card txn">' +
        '<div class="txn-main">' +
          '<div class="name">' + (TYPE_LABEL[t.type] || t.type) + '<span class="tag ' + t.type + '">' + fmtDate(t.ts) + '</span></div>' +
          '<div class="item-sub">' + fmt(t.before) + ' → ' + fmt(t.after) +
            (t.receiver ? ' · 领取人：' + esc(t.receiver) : '') +
            (t.note ? ' · ' + esc(t.note) : '') + '</div>' +
        '</div>' +
        '<div class="txn-qty ' + (t.qty < 0 ? 'neg' : 'pos') + '">' + sign + fmt(t.qty) + '</div>' +
      '</div>';
    }).join('');
  }
  view.innerHTML = html;
}

function renderStock(view) {
  view.innerHTML =
    '<div class="summary">共 <b>' + state.items.length + '</b> 种商品</div>' +
    '<div class="toolbar">' +
      '<input id="search" type="search" placeholder="搜索品名 / 规格" value="' + esc(search) + '">' +
      '<button class="btn primary" data-act="add">＋ 商品</button>' +
    '</div>' +
    '<div id="stockList"></div>';
  const s = document.getElementById('search');
  if (s) s.addEventListener('input', (e) => { search = e.target.value; renderStockList(); });
  renderStockList();
}

function renderStockList() {
  const box = document.getElementById('stockList');
  if (!box) return;
  const q = search.trim().toLowerCase();
  let list = state.items;
  if (q) {
    list = list.filter((it) => ((it.name || '') + ' ' + (it.spec || '')).toLowerCase().indexOf(q) >= 0);
  }
  if (!list.length) {
    box.innerHTML = '<div class="empty">' +
      (state.items.length ? '没有匹配的商品' : '还没有商品，点右上角“＋ 商品”添加') + '</div>';
    return;
  }
  box.innerHTML = list.map(itemHtml).join('');
}

function renderTxns(view) {
  view.innerHTML =
    '<div class="toolbar">' +
      '<select id="txnFilter">' +
        '<option value="all">全部</option>' +
        '<option value="in">入库</option>' +
        '<option value="out">出库</option>' +
      '</select>' +
    '</div>' +
    '<div id="txnList"></div>';
  const sel = document.getElementById('txnFilter');
  sel.value = txnFilter;
  sel.addEventListener('change', (e) => { txnFilter = e.target.value; renderTxnList(); });
  renderTxnList();
}

function renderTxnList() {
  const box = document.getElementById('txnList');
  if (!box) return;
  let list = state.txns.slice().reverse();
  if (txnFilter !== 'all') list = list.filter((t) => t.type === txnFilter);
  list = list.slice(0, 500);
  if (!list.length) {
    box.innerHTML = '<div class="empty">暂无流水</div>';
    return;
  }
  box.innerHTML = list.map((t) => {
    const sign = t.qty > 0 ? '+' : '';
    return '<div class="card txn">' +
      '<div class="txn-main">' +
        '<div class="name">' + esc(t.name) + '<span class="tag ' + t.type + '">' + (TYPE_LABEL[t.type] || t.type) + '</span></div>' +
        '<div class="item-sub">' + fmtDate(t.ts) + ' · ' + fmt(t.before) + ' → ' + fmt(t.after) +
          (t.receiver ? ' · 领取人：' + esc(t.receiver) : '') +
          (t.note ? ' · ' + esc(t.note) : '') + '</div>' +
      '</div>' +
      '<div class="txn-qty ' + (t.qty < 0 ? 'neg' : 'pos') + '">' + sign + fmt(t.qty) + '</div>' +
    '</div>';
  }).join('');
}

function renderCheck(view) {
  let cards = '';
  if (state.items.length) {
    cards = state.items.map((it) =>
      '<div class="card check-item" data-id="' + it.id + '">' +
        '<div class="item-head">' +
          '<div>' +
            '<div class="item-name">' + esc(it.name) + '</div>' +
            '<div class="item-sub">' + esc(it.spec || '—') + ' · 账面 ' + fmt(it.stock) + ' ' + esc(it.unit || '') + '</div>' +
          '</div>' +
          '<input class="qty-input" type="number" inputmode="decimal" min="0" step="any" placeholder="实盘" data-check="' + it.id + '">' +
        '</div>' +
        '<div class="diff" data-diff="' + it.id + '"></div>' +
      '</div>'
    ).join('');
  } else {
    cards = '<div class="empty">还没有商品</div>';
  }
  view.innerHTML =
    '<div class="hint">填写每个商品的实盘数量（留空表示不盘），提交后自动算出盘盈/盘亏并记入盘点记录。</div>' +
    '<div id="checkList">' + cards + '</div>' +
    '<button class="btn primary block" data-act="submitCheck">提交盘点</button>';
}

function renderMore(view) {
  view.innerHTML =
    '<div class="card">' +
      '<button class="btn primary block" data-act="exportExcel">导出 Excel（库存 + 流水）</button>' +
      '<button class="btn block" data-goto="txn">查看流水记录</button>' +
      '<button class="btn block" data-act="backup">导出备份 JSON</button>' +
      '<label class="btn block">导入备份 JSON<input type="file" id="importFile" accept=".json,application/json" hidden></label>' +
      '<button class="btn block danger" data-act="clear">清空所有数据</button>' +
    '</div>' +
    '<div class="note-box">数据保存在本机浏览器里，换手机、清除网站数据或卸载主屏幕 App 会丢失。请定期“导出备份 JSON”存到“文件”App 或微信收藏。<br>已添加到主屏幕后，断网也能使用。</div>';
}

function render() {
  const view = document.getElementById('view');
  if (!view) return;
  const brand = document.getElementById('brand');
  let title = TITLES[currentTab] || '库存管理';
  if (currentTab === 'inv' && detailItemId) {
    const dit = byId(detailItemId);
    if (dit) title = dit.name;
  }
  if (brand) brand.textContent = title;
  const back = document.getElementById('backBtn');
  if (back) back.hidden = (currentTab === 'home');
  if (currentTab === 'home') renderHome(view);
  else if (currentTab === 'stock') renderStock(view);
  else if (currentTab === 'out') renderOut(view);
  else if (currentTab === 'txn') renderTxns(view);
  else if (currentTab === 'inv') {
    if (detailItemId) {
      const it = byId(detailItemId);
      if (it) renderItemDetail(view, it);
      else { detailItemId = null; renderInventory(view); }
    } else {
      renderInventory(view);
    }
  }
  else renderMore(view);
}

function onViewClick(e) {
  const btn = e.target.closest('[data-act], [data-goto]');
  if (!btn) return;
  if (btn.dataset.goto) { detailItemId = null; currentTab = btn.dataset.goto; render(); return; }
  const act = btn.dataset.act;
  const id = btn.dataset.id;
  if (act === 'add') openItemModal(null);
  else if (act === 'edit') openItemModal(byId(id));
  else if (act === 'delete') deleteItem(id);
  else if (act === 'detail') { detailItemId = id; render(); }
  else if (act === 'in' || act === 'out') openTxnModal(act, id);
  else if (act === 'exportExcel') exportExcel();
  else if (act === 'backup') backupJson();
  else if (act === 'clear') clearData();
}

function deleteItem(id) {
  const it = byId(id);
  if (!it) return;
  if (!confirm('删除商品“' + it.name + '”？\n它的库存和所有进出记录也会一起删除，不可恢复。')) return;
  state.items = state.items.filter((x) => x.id !== id);
  state.txns = state.txns.filter((t) => t.itemId !== id);
  if (detailItemId === id) detailItemId = null;
  saveState();
  render();
}

function onViewInput(e) {
  const el = e.target;
  if (!el.matches || !el.matches('[data-check]')) return;
  const id = el.dataset.check;
  const item = byId(id);
  if (!item) return;
  const diffEl = document.querySelector('[data-diff="' + id + '"]');
  if (!diffEl) return;
  const v = el.value;
  if (v === '') { diffEl.textContent = ''; diffEl.className = 'diff'; return; }
  const n = Number(v);
  if (isNaN(n)) { diffEl.textContent = '请输入数字'; diffEl.className = 'diff'; return; }
  const d = n - item.stock;
  if (d === 0) {
    diffEl.textContent = '差异 0 · 一致';
    diffEl.className = 'diff ok';
  } else {
    diffEl.textContent = '差异 ' + (d > 0 ? '+' : '') + fmt(d) + (d > 0 ? '（盘盈）' : '（盘亏）');
    diffEl.className = 'diff ' + (d > 0 ? 'pos' : 'neg');
  }
}

function onViewChange(e) {
  if (e.target.id === 'importFile') importFile(e);
}

function submitCheck() {
  const inputs = document.querySelectorAll('[data-check]');
  let count = 0;
  inputs.forEach((inp) => {
    if (inp.value === '') return;
    const n = Number(inp.value);
    if (isNaN(n) || n < 0) return;
    const item = byId(inp.dataset.check);
    if (!item) return;
    const before = item.stock;
    const after = n;
    if (after === before) return;
    item.stock = after;
    state.txns.push({
      id: uid(), ts: Date.now(), itemId: item.id, name: item.name,
      spec: item.spec, unit: item.unit, type: 'check',
      qty: after - before, before: before, after: after, note: ''
    });
    count++;
  });
  if (count === 0) {
    alert('没有需要调整的项目（只有实盘数与账面不同才会记录）');
    return;
  }
  saveState();
  render();
  alert('盘点完成，调整了 ' + count + ' 项');
}

function showModal(html) {
  const m = document.getElementById('modal');
  m.innerHTML = '<div class="sheet">' + html + '</div>';
  m.classList.add('show');
}

function closeModal() {
  const m = document.getElementById('modal');
  m.classList.remove('show');
  m.innerHTML = '';
}

function openItemModal(item) {
  const editing = !!item;
  showModal(
    '<h3>' + (editing ? '编辑商品' : '新增商品') + '</h3>' +
    '<form id="itemForm">' +
      '<label>品名<input name="name" required value="' + esc(item ? item.name : '') + '"></label>' +
      '<label>规格<input name="spec" value="' + esc(item ? item.spec : '') + '" placeholder="可选"></label>' +
      '<label>单位<input name="unit" value="' + esc(item ? item.unit : '个') + '" placeholder="个 / 箱 / 包"></label>' +
      '<label>当前库存<input name="stock" type="number" inputmode="decimal" step="any" min="0" value="' + (item ? fmt(item.stock) : '0') + '"></label>' +
      '<div class="form-actions">' +
        '<button type="button" class="btn ghost" id="cancelBtn">取消</button>' +
        '<button type="submit" class="btn primary">保存</button>' +
      '</div>' +
    '</form>'
  );
  document.getElementById('cancelBtn').onclick = closeModal;
  document.getElementById('itemForm').onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    const name = f.elements['name'].value.trim();
    if (!name) { alert('请填写品名'); return; }
    const spec = f.elements['spec'].value.trim();
    const unit = f.elements['unit'].value.trim() || '个';
    const stockVal = Math.max(0, Number(f.elements['stock'].value) || 0);
    if (editing) {
      const before = item.stock;
      item.name = name; item.spec = spec; item.unit = unit; item.min = 0;
      if (stockVal !== before) {
        item.stock = stockVal;
        state.txns.push({
          id: uid(), ts: Date.now(), itemId: item.id, name: item.name,
          spec: item.spec, unit: item.unit, type: 'set',
          qty: stockVal - before, before: before, after: stockVal, note: '库存调整'
        });
      }
    } else {
      const newItem = { id: uid(), name: name, spec: spec, unit: unit, stock: stockVal, min: 0 };
      state.items.push(newItem);
      if (stockVal > 0) {
        state.txns.push({
          id: uid(), ts: Date.now(), itemId: newItem.id, name: newItem.name,
          spec: newItem.spec, unit: newItem.unit, type: 'in',
          qty: stockVal, before: 0, after: stockVal, note: '初始库存'
        });
      }
    }
    saveState();
    closeModal();
    render();
  };
}

function openTxnModal(type, id) {
  const item = byId(id);
  if (!item) return;
  const isIn = type === 'in';
  showModal(
    '<h3>' + (isIn ? '入库' : '出库') + ' · ' + esc(item.name) + '</h3>' +
    '<div class="item-sub">当前库存：' + fmt(item.stock) + ' ' + esc(item.unit || '') + '</div>' +
    '<form id="txnForm" style="margin-top:10px">' +
      '<label>数量<input name="qty" type="number" inputmode="decimal" step="any" min="0" required></label>' +
      (isIn ? '' : '<label>领取人<input name="receiver" required placeholder="谁领的"></label>') +
      '<label>时间<input name="time" type="datetime-local" value="' + toLocalInput(Date.now()) + '" required></label>' +
      '<label>备注<input name="note" placeholder="可选"></label>' +
      '<div class="form-actions">' +
        '<button type="button" class="btn ghost" id="cancelBtn2">取消</button>' +
        '<button type="submit" class="btn primary">确定</button>' +
      '</div>' +
    '</form>'
  );
  document.getElementById('cancelBtn2').onclick = closeModal;
  document.getElementById('txnForm').onsubmit = (e) => {
    e.preventDefault();
    const f = e.target;
    const qty = Number(f.elements['qty'].value);
    const note = f.elements['note'].value.trim();
    const receiver = isIn ? '' : (f.elements['receiver'].value || '').trim();
    let ts = Date.now();
    const tv = f.elements['time'].value;
    if (tv) {
      const d = new Date(tv);
      if (!isNaN(d.getTime())) ts = d.getTime();
    }
    if (!(qty > 0)) { alert('数量要大于 0'); return; }
    if (!isIn && !receiver) { alert('请填写领取人'); return; }
    if (!isIn && qty > item.stock) {
      alert('库存不足，当前只有 ' + fmt(item.stock) + ' ' + (item.unit || '') + '。');
      return;
    }
    const before = item.stock;
    const after = isIn ? before + qty : before - qty;
    item.stock = after;
    state.txns.push({
      id: uid(), ts: ts, itemId: item.id, name: item.name,
      spec: item.spec, unit: item.unit, type: type, qty: qty,
      before: before, after: after, receiver: receiver, note: note
    });
    saveState();
    closeModal();
    render();
  };
}

async function saveBlob(blob, filename) {
  try {
    if (navigator.canShare && typeof File !== 'undefined') {
      const file = new File([blob], filename, { type: blob.type || 'application/octet-stream' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: filename });
        return;
      }
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function exportExcel() {
  if (typeof XLSX === 'undefined') { alert('Excel 组件未加载，请刷新后重试'); return; }
  const wb = XLSX.utils.book_new();

  const stockRows = state.items.map((it) => ({
    品名: it.name, 规格: it.spec || '', 单位: it.unit || '',
    当前库存: it.stock
  }));
  const wsStock = XLSX.utils.json_to_sheet(stockRows.length ? stockRows : [{ 品名: '（暂无商品）' }]);
  XLSX.utils.book_append_sheet(wb, wsStock, '库存');

  const txnRows = state.txns.slice().reverse().map((t) => ({
    时间: fmtDate(t.ts), 品名: t.name, 规格: t.spec || '', 单位: t.unit || '',
    类型: TYPE_LABEL[t.type] || t.type, 数量: t.qty, 变动前: t.before, 变动后: t.after,
    领取人: t.receiver || '', 备注: t.note || ''
  }));
  const wsTxn = XLSX.utils.json_to_sheet(txnRows.length ? txnRows : [{ 时间: '（暂无记录）' }]);
  XLSX.utils.book_append_sheet(wb, wsTxn, '出入库记录');

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const d = new Date();
  const name = '库存管理_' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '.xlsx';
  saveBlob(blob, name);
}

function backupJson() {
  const data = JSON.stringify(state, null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const d = new Date();
  const name = '库存备份_' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '.json';
  saveBlob(blob, name);
}

function importFile(e) {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (!data || !Array.isArray(data.items)) throw new Error('文件格式不对（缺少 items）');
      if (!confirm('导入会覆盖当前所有数据，确定继续？')) return;
      const items = data.items.map((it) => ({
        id: String(it.id || uid()), name: String(it.name || ''),
        spec: String(it.spec || ''), unit: String(it.unit || '个'),
        stock: Number(it.stock) || 0, min: Number(it.min) || 0
      }));
      const txns = Array.isArray(data.txns) ? data.txns.map((t) => ({
        id: String(t.id || uid()), ts: Number(t.ts) || Date.now(),
        itemId: String(t.itemId || ''), name: String(t.name || ''),
        spec: String(t.spec || ''), unit: String(t.unit || ''),
        type: String(t.type || 'in'), qty: Number(t.qty) || 0,
        before: Number(t.before) || 0, after: Number(t.after) || 0,
        receiver: String(t.receiver || ''), note: String(t.note || '')
      })) : [];
      state = { items: items, txns: txns };
      saveState();
      render();
      alert('导入成功');
    } catch (err) {
      alert('导入失败：' + (err.message || err));
    }
  };
  reader.readAsText(file);
}

function clearData() {
  if (!confirm('确定清空所有商品和流水？此操作不可恢复！')) return;
  state = { items: [], txns: [] };
  saveState();
  render();
}

function init() {
  const back = document.getElementById('backBtn');
  if (back) back.addEventListener('click', () => {
    if (detailItemId) { detailItemId = null; render(); return; }
    currentTab = 'home';
    render();
  });
  const view = document.getElementById('view');
  view.addEventListener('click', onViewClick);
  view.addEventListener('input', onViewInput);
  view.addEventListener('change', onViewChange);
  const modal = document.getElementById('modal');
  modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
  render();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js?v=10').catch(() => { });
  }
}

document.addEventListener('DOMContentLoaded', init);
