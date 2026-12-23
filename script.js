// ===== Constants =====
const CATEGORIES = { Top: '👕', Bottom: '👖', Dress: '👗', Outerwear: '🧥', Footwear: '👟', Accessory: '👜' };
const SEASONS = ['All', 'Summer', 'Monsoon', 'Winter'];
const OCCASIONS = ['Casual', 'Formal', 'Party', 'Sports', 'Ethnic'];
const KEY = 'closetiq-data';

// ===== State =====
let data = load();
let editingId = null;

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && Array.isArray(saved.items)) return saved;
  } catch (e) { /* storage unavailable or corrupted */ }
  return { items: [], outfits: [], plan: {}, dark: false };
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); }
  catch (e) { toast('Storage is full. Export a backup or remove some photos.'); }
}

// ===== Helpers =====
const $ = (sel) => document.querySelector(sel);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const findItem = (id) => data.items.find((i) => i.id === id);
const options = (list, first) =>
  (first ? `<option value="">${first}</option>` : '') + list.map((v) => `<option>${v}</option>`).join('');
// Local date as YYYY-MM-DD (toISOString would use UTC)
const dateKey = (d) => [d.getFullYear(), d.getMonth() + 1, d.getDate()]
  .map((n) => String(n).padStart(2, '0')).join('-');

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('show'), 2500);
}

function thumb(item) {
  if (item.photo) return `<div class="thumb"><img src="${esc(item.photo)}" alt="${esc(item.name)}"></div>`;
  return `<div class="thumb" style="background:${esc(item.color)}33">${CATEGORIES[item.category] || '👚'}</div>`;
}

const mini = (i) => `<div class="mini">${thumb(i)}${esc(i.name)}</div>`;

// Shrinks photos so they fit in localStorage
function resizeImage(file, max = 500) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.8));
    };
    img.onerror = reject;
    img.src = url;
  });
}

// ===== Wardrobe =====
function renderItems() {
  const q = $('#search').value.trim().toLowerCase();
  const cat = $('#filterCategory').value;
  const season = $('#filterSeason').value;
  const fav = $('#filterFav').checked;

  const list = data.items.filter((i) =>
    (i.name.toLowerCase().includes(q) || colorName(i.color).includes(q)) &&
    (!cat || i.category === cat) &&
    (!season || i.season === season || i.season === 'All') &&
    (!fav || i.favorite));

  $('#itemGrid').innerHTML = list.map((i) => `
    <article class="card" data-id="${esc(i.id)}">
      ${thumb(i)}
      <div class="body">
        <h3>${esc(i.name)} ${i.favorite ? '❤️' : ''}</h3>
        <small>${esc(i.category)} · ${esc(i.season)} · ${esc(i.occasion)}</small><br>
        <small>Worn ${i.wears}× ${i.price && i.wears ? `· ₹${Math.round(i.price / i.wears)}/wear` : ''}</small><br>
        <span class="tag ${i.dirty ? 'dirty' : ''}">${i.dirty ? 'In laundry' : 'Clean'}</span>
        <div class="row">
          <button data-act="wear">Wore it</button>
          <button data-act="wash">${i.dirty ? 'Washed' : 'Laundry'}</button>
          <button data-act="fav" aria-label="Favorite">${i.favorite ? '💔' : '🤍'}</button>
          <button data-act="edit">Edit</button>
          <button data-act="delete">Delete</button>
        </div>
      </div>
    </article>`).join('') ||
    `<div class="empty">No items found. Add one, or load sample items from the Insights tab.</div>`;
}

// Rough color name so users can search "blue", "red" etc.
function colorName(hex) {
  const [r, g, b] = [1, 3, 5].map((n) => parseInt(hex.slice(n, n + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (max < 0.2) return 'black';
  if (d < 0.12) return max > 0.85 ? 'white' : 'grey';
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  if (h < 15 || h >= 340) return 'red';
  if (h < 45) return max < 0.6 ? 'brown' : 'orange';
  if (h < 70) return 'yellow';
  if (h < 170) return 'green';
  if (h < 255) return 'blue';
  if (h < 290) return 'purple';
  return 'pink';
}

function openForm(item) {
  const f = $('#itemForm');
  f.reset();
  editingId = item ? item.id : null;
  $('#formTitle').textContent = item ? 'Edit item' : 'Add item';
  if (item) {
    ['name', 'category', 'color', 'season', 'occasion', 'price']
      .forEach((k) => { f.elements[k].value = item[k]; });
  }
  $('#itemDialog').showModal();
}

async function submitForm(e) {
  e.preventDefault();
  const f = e.target.elements;
  const old = findItem(editingId);
  const name = f['name'].value.trim();
  if (!name) return toast('Please enter a name');

  let photo = old?.photo || '';
  if (f.photo.files[0]) {
    try { photo = await resizeImage(f.photo.files[0]); }
    catch { return toast('Could not read that image'); }
  }

  const item = {
    id: old?.id || uid(),
    name,
    category: f.category.value,
    color: f.color.value,
    season: f.season.value,
    occasion: f.occasion.value,
    price: Number(f.price.value) || 0,
    photo,
    wears: old?.wears || 0,
    lastWorn: old?.lastWorn || 0,
    favorite: old?.favorite || false,
    dirty: old?.dirty || false,
  };
  if (old) Object.assign(old, item);
  else data.items.unshift(item);

  $('#itemDialog').close();
  commit('Item saved');
}

function itemAction(e) {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const item = findItem(btn.closest('.card').dataset.id);
  const act = btn.dataset.act;

  if (act === 'edit') return openForm(item);
  if (act === 'wear') { item.wears++; item.lastWorn = Date.now(); }
  if (act === 'wash') item.dirty = !item.dirty;
  if (act === 'fav') item.favorite = !item.favorite;
  if (act === 'delete') {
    if (!confirm(`Delete "${item.name}"?`)) return;
    data.items = data.items.filter((i) => i.id !== item.id);
    data.outfits.forEach((o) => { o.items = o.items.filter((id) => id !== item.id); });
    data.outfits = data.outfits.filter((o) => o.items.length);
  }
  commit();
}

// ===== Outfits =====
function renderBuilder() {
  const selected = selectedIds();
  $('#builder').innerHTML = Object.keys(CATEGORIES).map((cat) => `
    <label>${cat}
      <select data-cat="${cat}">
        <option value="">None</option>
        ${data.items.filter((i) => i.category === cat).map((i) =>
          `<option value="${esc(i.id)}" ${selected.includes(i.id) ? 'selected' : ''}>${esc(i.name)}</option>`).join('')}
      </select>
    </label>`).join('');
  renderPreview();
}

const selectedIds = () => [...document.querySelectorAll('#builder select')].map((s) => s.value).filter(Boolean);

function renderPreview() {
  $('#preview').innerHTML = selectedIds().map((id) => mini(findItem(id))).join('');
}

function suggest() {
  const occasion = $('#sugOccasion').value;
  const season = $('#sugSeason').value;
  const pool = data.items.filter((i) => !i.dirty &&
    i.occasion === occasion &&
    (season === 'All' || i.season === season || i.season === 'All'));

  // Random choice among the 3 least recently worn
  const pick = (cat) => {
    const c = pool.filter((i) => i.category === cat).sort((a, b) => a.lastWorn - b.lastWorn).slice(0, 3);
    return c[Math.floor(Math.random() * c.length)];
  };

  const top = pick('Top'), bottom = pick('Bottom'), dress = pick('Dress');
  let base = [];
  if (top && bottom && (!dress || Math.random() < 0.6)) base = [top, bottom];
  else if (dress) base = [dress];
  if (!base.length) return toast('Need a clean top and bottom, or a dress, for this occasion');

  const extras = [pick('Footwear'), pick('Accessory'), season === 'Winter' ? pick('Outerwear') : null];
  const ids = [...base, ...extras].filter(Boolean).map((i) => i.id);

  document.querySelectorAll('#builder select').forEach((s) => {
    s.value = ids.find((id) => findItem(id).category === s.dataset.cat) || '';
  });
  renderPreview();
}

function saveOutfit() {
  const items = selectedIds();
  if (!items.length) return toast('Select at least one item');
  const name = $('#outfitName').value.trim() || `Outfit ${data.outfits.length + 1}`;
  data.outfits.unshift({ id: uid(), name, items });
  $('#outfitName').value = '';
  commit('Outfit saved');
}

function renderOutfits() {
  $('#outfitList').innerHTML = data.outfits.map((o) => `
    <article class="card body" data-id="${esc(o.id)}">
      <h3>${esc(o.name)}</h3>
      <div class="preview">${o.items.map((id) => mini(findItem(id))).join('')}</div>
      <div class="row">
        <button data-act="wear">Wore it</button>
        <button data-act="delete">Delete</button>
      </div>
    </article>`).join('') || `<div class="empty">No saved outfits yet.</div>`;
}

function outfitAction(e) {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const id = btn.closest('.card').dataset.id;
  const outfit = data.outfits.find((o) => o.id === id);
  if (btn.dataset.act === 'wear') {
    outfit.items.map(findItem).forEach((i) => { i.wears++; i.lastWorn = Date.now(); });
    return commit('Wear count updated');
  }
  data.outfits = data.outfits.filter((o) => o.id !== id);
  commit('Outfit deleted');
}

// ===== Planner =====
function renderPlanner() {
  $('#week').innerHTML = Array.from({ length: 7 }, (_, n) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    const key = dateKey(d);
    const outfit = data.outfits.find((o) => o.id === data.plan[key]);
    return `<div class="panel">
      <h2>${n === 0 ? 'Today' : d.toLocaleDateString('en-IN', { weekday: 'long' })}
        <small>${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</small></h2>
      <select data-date="${key}" aria-label="Outfit for ${key}">
        <option value="">Not planned</option>
        ${data.outfits.map((o) =>
          `<option value="${esc(o.id)}" ${outfit?.id === o.id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}
      </select>
      <div class="preview">${outfit ? outfit.items.map((id) => mini(findItem(id))).join('') : ''}</div>
    </div>`;
  }).join('');
}

// ===== Insights =====
function renderInsights() {
  const items = data.items;
  const value = items.reduce((sum, i) => sum + i.price, 0);
  const used = items.filter((i) => i.wears > 0).length;
  const stats = [
    ['Total items', items.length],
    ['Wardrobe value', '₹' + value.toLocaleString('en-IN')],
    ['Usage rate', items.length ? Math.round((used / items.length) * 100) + '%' : '0%'],
    ['In laundry', items.filter((i) => i.dirty).length],
  ];
  $('#stats').innerHTML = stats.map(([label, v]) => `<div class="stat"><b>${v}</b>${label}</div>`).join('');

  const counts = Object.keys(CATEGORIES).map((c) => [c, items.filter((i) => i.category === c).length]);
  const max = Math.max(1, ...counts.map(([, n]) => n));
  $('#bars').innerHTML = counts.map(([c, n]) => `
    <div class="bar"><span>${c}</span>
      <div class="track"><div class="fill" style="width:${(n / max) * 100}%"></div></div>
      <span>${n}</span></div>`).join('');

  const li = (list, text) => list.map((i) => `<li>${text(i)}</li>`).join('') || '<li>Nothing yet</li>';
  $('#mostWorn').innerHTML = li(
    items.filter((i) => i.wears).sort((a, b) => b.wears - a.wears).slice(0, 5),
    (i) => `${esc(i.name)} (${i.wears}×)`);
  $('#neverWorn').innerHTML = li(items.filter((i) => !i.wears).slice(0, 8), (i) => esc(i.name));
}

// ===== Backup & sample data =====
function exportData() {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  a.download = 'closetiq-backup.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

async function importData(e) {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const d = JSON.parse(await file.text());
    if (!Array.isArray(d.items) || !Array.isArray(d.outfits)) throw new Error('bad file');
    if (!confirm('Replace your current wardrobe with this backup?')) return;
    data = { plan: {}, dark: data.dark, ...d };
    commit('Backup restored');
  } catch {
    toast('That is not a valid ClosetIQ backup');
  } finally {
    e.target.value = '';
  }
}

function loadSample() {
  const rows = [
    ['White Shirt', 'Top', '#f2f2f2', 'All', 'Formal', 1200],
    ['Black Trousers', 'Bottom', '#111111', 'All', 'Formal', 1800],
    ['Formal Shoes', 'Footwear', '#5a3a22', 'All', 'Formal', 2500],
    ['Blue T-Shirt', 'Top', '#2f6fed', 'Summer', 'Casual', 500],
    ['Denim Jeans', 'Bottom', '#35507a', 'All', 'Casual', 1500],
    ['White Sneakers', 'Footwear', '#eeeeee', 'All', 'Casual', 2000],
    ['Red Dress', 'Dress', '#d7263d', 'All', 'Party', 2200],
    ['Grey Hoodie', 'Outerwear', '#888888', 'Winter', 'Casual', 1400],
    ['Wrist Watch', 'Accessory', '#c9a227', 'All', 'Casual', 3000],
  ];
  const fresh = rows
    .filter(([name]) => !data.items.some((i) => i.name === name))
    .map(([name, category, color, season, occasion, price]) => ({
      id: uid(), name, category, color, season, occasion, price,
      photo: '', wears: 0, lastWorn: 0, favorite: false, dirty: false,
    }));
  data.items.push(...fresh);
  commit(fresh.length ? 'Sample items added' : 'Sample items already added');
}

// ===== App =====
function renderAll() {
  document.body.classList.toggle('dark', data.dark);
  renderItems();
  renderBuilder();
  renderOutfits();
  renderPlanner();
  renderInsights();
}

function commit(msg) {
  save();
  renderAll();
  if (msg) toast(msg);
}

function init() {
  const cats = Object.keys(CATEGORIES);
  const f = $('#itemForm').elements;
  f.category.innerHTML = options(cats);
  f.season.innerHTML = options(SEASONS);
  f.occasion.innerHTML = options(OCCASIONS);
  $('#filterCategory').innerHTML = options(cats, 'All categories');
  $('#filterSeason').innerHTML = options(SEASONS.slice(1), 'All seasons');
  $('#sugOccasion').innerHTML = options(OCCASIONS);
  $('#sugSeason').innerHTML = options(SEASONS);

  $('#nav').addEventListener('click', (e) => {
    const view = e.target.dataset.view;
    if (!view) return;
    document.querySelectorAll('#nav button').forEach((b) => b.classList.toggle('active', b === e.target));
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === view));
  });
  $('#themeBtn').onclick = () => { data.dark = !data.dark; commit(); };
  ['#search', '#filterCategory', '#filterSeason', '#filterFav']
    .forEach((s) => $(s).addEventListener('input', renderItems));
  $('#addBtn').onclick = () => openForm();
  $('#cancelBtn').onclick = () => $('#itemDialog').close();
  $('#itemForm').addEventListener('submit', submitForm);
  $('#itemGrid').addEventListener('click', itemAction);
  $('#builder').addEventListener('change', renderPreview);
  $('#suggestBtn').onclick = suggest;
  $('#saveOutfit').onclick = saveOutfit;
  $('#outfitList').addEventListener('click', outfitAction);
  $('#week').addEventListener('change', (e) => {
    data.plan[e.target.dataset.date] = e.target.value;
    commit('Plan updated');
  });
  $('#exportBtn').onclick = exportData;
  $('#importFile').addEventListener('change', importData);
  $('#sampleBtn').onclick = loadSample;

  renderAll();
}

init();
