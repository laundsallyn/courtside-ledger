const byId = id => document.getElementById(id);
const product = byId('product');
const team = byId('team');
const player = byId('player');
const search = byId('search');
const hasImage = byId('has-image');
const results = byId('results');
const pagination = byId('pagination');
const pageSize = 24;
const countFormat = new Intl.NumberFormat('zh-Hans');
const alpha = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
const normalized = value => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

let mode = 'product';
let page = 1;
let searchTimer;
let data;
let productMap;
let teamMap;

function element(tag, value, className) {
  const node = document.createElement(tag);
  if (typeof value === 'string') node.textContent = value;
  if (className) node.className = className;
  return node;
}

function externalLink(label, url, className) {
  const link = element('a', label, className);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function setOptions(control, hint, pairs) {
  const current = control.value;
  control.replaceChildren(new Option(hint, ''), ...pairs.map(([value, label]) => new Option(label, value)));
  if (pairs.some(([value]) => current === value)) control.value = current;
}

function subjectLabel(subject) {
  const localized = data.names[normalized(subject)];
  return localized ? subject + ' · ' + localized : subject;
}

function teamLabel(code) {
  const [en, zh] = teamMap[code];
  return en ? zh + ' · ' + en : zh;
}

function updateSelectors() {
  const bySeries = data.cards.filter(card => !product.value || card.p === product.value);
  const codes = new Set(bySeries.flatMap(card => card.a.map(subject => subject[1])));
  const teams = [...codes].sort((a, b) => {
    if (a === 'UNK') return 1;
    if (b === 'UNK') return -1;
    return alpha.compare(teamMap[a][0], teamMap[b][0]);
  });
  setOptions(team, '全部球队', teams.map(code => [code, teamLabel(code)]));
  const names = new Map();
  for (const card of bySeries) {
    for (const [name, code] of card.a) {
      if (name && (!team.value || code === team.value)) names.set(normalized(name), subjectLabel(name));
    }
  }
  setOptions(player, '全部球员', [...names].sort((a, b) => alpha.compare(a[1], b[1])));
}

function subsetName(subset) {
  if (subset === 'BASE' || subset === 'BASE CARDS') return '基础卡 · Base';
  if (subset === 'TOPPS NOW') return 'Topps NOW';
  if (subset === 'TOPPS NOW TEAM & EVENT SETS') return 'Topps NOW 球队／赛事套卡';
  return subset;
}

function imageRegion(card, title) {
  const officialPage = card.v || card.u;
  const missing = element('span', '暂无官方卡图', 'missing');
  if (!card.i && !card.v) {
    const region = element('div', null, 'card-art');
    region.append(missing);
    return region;
  }
  const region = externalLink('', officialPage || card.i, 'card-art');
  region.setAttribute('aria-label', '查看官方卡图 · ' + title);
  if (!card.i) {
    missing.textContent = '在 Topps 查看卡图 ↗';
    region.append(missing);
    return region;
  }
  const image = element('img');
  image.alt = title + ' 官方卡图';
  image.loading = 'lazy';
  image.decoding = 'async';
  image.referrerPolicy = 'no-referrer';
  image.addEventListener('error', () => {
    if (officialPage) missing.textContent = '在 Topps 查看卡图 ↗';
    image.replaceWith(missing);
  }, { once: true });
  image.src = card.i;
  region.append(image);
  return region;
}

function cardElement(card) {
  const series = productMap.get(card.p);
  const title = card.t || [...new Set(card.a.map(subject => subject[0]).filter(Boolean))].join(' / ') || 'Topps 球队卡';
  const teamNames = [...new Set(card.a.map(([, code, note]) => {
    const [en, zh] = teamMap[code];
    if (code === 'UNK') return note ? note + '（球队待确认）' : zh;
    if (note === '同赛季清单' || note === '同系列基础卡') return zh + '（' + note + '）';
    return zh + (note ? '（原清单：' + note + '）' : ' · ' + en);
  }))];
  const box = element('article', null, 'card');
  const body = element('div', null, 'card-body');
  const sourceIndex = card.g?.[0] ?? 0;
  const source = card.u || series.sources[sourceIndex] + (card.g ? '#page=' + card.g[1] : '');
  body.append(
    element('h2', title, 'card-title'),
    element('p', (card.n ? '#' + card.n + ' · ' : '') + subsetName(card.s), 'card-meta'),
    element('p', series.name, 'card-product'),
    element('p', teamNames.join(' / '), 'card-team'),
    externalLink(card.u ? 'Topps 产品页 ↗' : 'Topps 清单 ↗', source, 'card-source')
  );
  box.append(imageRegion(card, title), body);
  return box;
}

function render() {
  const terms = search.value.trim().split(/\s+/).map(normalized).filter(Boolean);
  const matched = data.cards.filter(card =>
    (!product.value || card.p === product.value) &&
    (!hasImage.checked || card.i) &&
    ((!team.value && !player.value) || card.a.some(([name, code]) =>
      (!team.value || code === team.value) && (!player.value || normalized(name) === player.value))) &&
    terms.every(term => card.searchText.includes(term))
  );
  const pages = Math.max(1, Math.ceil(matched.length / pageSize));
  page = Math.min(page, pages);
  const start = (page - 1) * pageSize;
  const visible = matched.slice(start, start + pageSize);
  byId('count').textContent = countFormat.format(matched.length) + ' 条记录';
  byId('filter-summary').textContent = visible.length ? countFormat.format(start + 1) + '–' +
    countFormat.format(start + visible.length) : '';
  const series = productMap.get(product.value);
  byId('sources').replaceChildren(...(series?.sources || []).map((url, index) =>
    externalLink(series.now ? 'Topps NOW 归档 ↗' : index ? '零售版官方清单 ↗' :
      series.sources.length > 1 ? 'Hobby 官方清单 ↗' : '官方清单 ↗', url)));
  results.replaceChildren(...(visible.length ? visible.map(cardElement) : [element('p', '没有符合条件的卡片。', 'empty')]));
  results.setAttribute('aria-busy', 'false');
  pagination.hidden = pages === 1;
  byId('page-status').textContent = '第 ' + page + ' / ' + countFormat.format(pages) + ' 页';
  byId('previous').disabled = page <= 1;
  byId('next').disabled = page >= pages;
}

function changeMode(nextMode) {
  mode = nextMode;
  const teamMode = mode === 'team';
  byId('by-product').setAttribute('aria-pressed', String(!teamMode));
  byId('by-team').setAttribute('aria-pressed', String(teamMode));
  byId('product-field').hidden = teamMode;
  byId('fields').classList.toggle('team-mode', teamMode);
  if (teamMode) product.value = '';
  refresh();
}

function refresh() {
  page = 1;
  updateSelectors();
  render();
}

function changePage(delta) {
  page += delta;
  render();
  byId('count').scrollIntoView({ block: 'start' });
}

async function start() {
  const dataset = new URL('./cards.json', import.meta.url);
  dataset.search = new URL(import.meta.url).search;
  const response = await fetch(dataset);
  if (!response.ok) throw new Error('Could not load the Topps catalog');
  data = await response.json();
  productMap = new Map(data.products.map(series => [series.id, series]));
  teamMap = data.teams;
  const teamCodes = new Set();
  let images = 0;
  for (const card of data.cards) {
    const subjects = card.a.map(([name, code, note]) => {
      teamCodes.add(code);
      return [subjectLabel(name), teamLabel(code), code, note].filter(Boolean).join(' ');
    });
    card.searchText = [card.n, card.s, card.t, productMap.get(card.p).name, ...subjects].filter(Boolean).map(normalized).join(' ');
    if (card.i) images++;
  }
  byId('scope').textContent = '发行范围 ' + data.range.join(' 至 ');
  byId('product-total').textContent = countFormat.format(data.products.length);
  byId('team-total').textContent = countFormat.format(data.activeTeams.filter(code => teamCodes.has(code)).length);
  byId('card-total').textContent = countFormat.format(data.cards.length);
  byId('image-total').textContent = countFormat.format(images);
  setOptions(product, '全部产品', data.products.map(series =>
    [series.id, series.name + ' (' + countFormat.format(series.count) + ')']));
  for (const control of [product, team, player, hasImage, byId('reset')]) control.disabled = false;
  byId('by-product').addEventListener('click', () => changeMode('product'));
  byId('by-team').addEventListener('click', () => changeMode('team'));
  for (const control of [product, team, player, hasImage]) control.addEventListener('change', refresh);
  search.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { page = 1; render(); }, 100);
  });
  byId('reset').addEventListener('click', () => {
    product.value = team.value = player.value = search.value = '';
    hasImage.checked = false;
    refresh();
  });
  byId('previous').addEventListener('click', () => changePage(-1));
  byId('next').addEventListener('click', () => changePage(1));
  refresh();
}

start().catch(() => {
  byId('count').textContent = '卡册加载失败';
  results.setAttribute('aria-busy', 'false');
  results.replaceChildren(element('p', '请刷新页面后重试。', 'empty'));
});
