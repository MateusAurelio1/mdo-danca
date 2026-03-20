let members  = [];
let logs     = [];
let isAbsent = false;
let db       = null;
let isConfigured = false;

/* ---- Detecta configuração -------------------------------- */
function checkConfig() {
  try {
    isConfigured =
      firebaseConfig.apiKey      !== 'COLE_AQUI' &&
      firebaseConfig.databaseURL !== 'COLE_AQUI' &&
      firebaseConfig.databaseURL &&
      firebaseConfig.databaseURL.includes('firebaseio.com');
  } catch { isConfigured = false; }
  return isConfigured;
}

/* ---- Init Firebase Realtime DB --------------------------- */
function initFirebase() {
  firebase.initializeApp(firebaseConfig);
  db = firebase.database();
}

/* ---- Listeners em tempo real ----------------------------- */
function startListeners() {
  /* Monitora conexão real com o servidor */
  firebase.database().ref('.info/connected').on('value', snap => {
    if (snap.val() === true) {
      setStatus('🟢 Sincronizado em tempo real', 'dot-online');
    } else {
      setStatus('🟡 Sem conexão — tentando reconectar…', 'dot-offline');
    }
  });

  /* Membros — atualiza em tempo real em todos os dispositivos */
  db.ref('members').on('value', snap => {
    const data = snap.val() || {};
    members = Object.entries(data).map(([id, val]) => ({ id, ...val }));
    members.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    renderAll();
  }, err => {
    console.error('Erro membros:', err);
    setStatus('❌ Sem permissão — verifique as regras do banco', 'dot-error');
    showAlert('Erro de permissão. Veja as instruções no firebase-config.js', 'error');
  });

  /* Registros — atualiza em tempo real em todos os dispositivos */
  db.ref('logs').on('value', snap => {
    const data = snap.val() || {};
    logs = Object.entries(data).map(([id, val]) => ({ id, ...val }));
    logs.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    renderAll();
  }, err => {
    console.error('Erro logs:', err);
  });
}

/* ---- CRUD Realtime Database ------------------------------ */
async function dbAddMember(name) {
  const ref = db.ref('members').push();
  await ref.set({ name, createdAt: Date.now() });
}

async function dbDeleteMember(id) {
  await db.ref(`members/${id}`).remove();
  /* Remove registros do membro */
  const snap = await db.ref('logs').once('value');
  const data = snap.val() || {};
  const removes = Object.entries(data)
    .filter(([, v]) => v.memberId === id)
    .map(([k]) => db.ref(`logs/${k}`).remove());
  await Promise.all(removes);
}

async function dbAddLog(entry) {
  const ref = db.ref('logs').push();
  await ref.set({ ...entry, createdAt: Date.now() });
}

async function dbDeleteLog(id) {
  await db.ref(`logs/${id}`).remove();
}

async function dbClearAll() {
  await db.ref('members').remove();
  await db.ref('logs').remove();
}

/* ---- localStorage fallback (sem Firebase) ---------------- */
function lsSave() {
  localStorage.setItem('vd-members', JSON.stringify(members));
  localStorage.setItem('vd-logs',    JSON.stringify(logs));
}
function lsLoad() {
  try {
    const m = localStorage.getItem('vd-members');
    const l = localStorage.getItem('vd-logs');
    if (m) members = JSON.parse(m);
    if (l) logs    = JSON.parse(l);
  } catch {}
}

/* ---- Status indicator ------------------------------------ */
function setStatus(msg, dotClass) {
  const text = document.getElementById('data-status-text');
  const dot  = document.getElementById('status-dot');
  if (text) text.textContent = msg;
  if (dot)  dot.className = `data-status-dot ${dotClass}`;
}

/* ---- Loading screen -------------------------------------- */
function hideLoading(msg) {
  const el = document.getElementById('loading-text');
  if (el) el.textContent = msg;
  const screen = document.getElementById('loading-screen');
  screen.classList.add('fade-out');
  setTimeout(() => {
    screen.style.display = 'none';
    document.getElementById('app-root').style.display = '';
  }, 420);
}

/* ---- Helpers --------------------------------------------- */
function showAlert(msg, type = 'error') {
  const box = document.getElementById('alert-box');
  box.textContent = msg;
  box.className   = `alert alert-${type}`;
  clearTimeout(box._t);
  box._t = setTimeout(() => { box.className = 'alert hidden'; }, 3500);
}

function getStats(memberObj) {
  const ml = logs.filter(l => l.memberId === memberObj.id);
  return {
    totalM:   ml.reduce((s, l) => s + (l.m || 0), 0),
    totalD:   ml.reduce((s, l) => s + (l.d || 0), 0),
    totalO:   ml.reduce((s, l) => s + (l.o || 0), 0),
    absences: ml.filter(l => l.absent).length,
  };
}

function initDate() {
  const el = document.getElementById('reg-date');
  if (el) el.value = new Date().toISOString().split('T')[0];
}

function escHtml(str) {
  return String(str || '')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

/* ---- Render: Members ------------------------------------- */
function renderMembers() {
  const list  = document.getElementById('members-list');
  const count = document.getElementById('member-count');
  count.textContent = members.length;

  if (members.length === 0) {
    list.innerHTML = '<div class="empty-state">Nenhum membro cadastrado ainda.</div>';
    return;
  }

  list.innerHTML = '';
  const grid = document.createElement('div');
  grid.className = 'members-grid';

  members.forEach(m => {
    const s   = getStats(m);
    const row = document.createElement('div');
    row.className = 'member-row';
    row.innerHTML = `
      <div class="member-name">${escHtml(m.name)}</div>
      <div class="member-stats">
        <div class="stat-badge"><span class="stat-value">${s.totalM}</span><span class="stat-label">Meditação</span></div>
        <div class="stat-badge"><span class="stat-value highlight">${s.totalD}</span><span class="stat-label">Versículos</span></div>
        <div class="stat-badge"><span class="stat-value">${s.totalO}</span><span class="stat-label">Oração</span></div>
        <div class="stat-badge"><span class="stat-value">${s.absences}</span><span class="stat-label">Faltas</span></div>
      </div>
      <button class="delete-btn" data-id="${escHtml(m.id)}" data-name="${escHtml(m.name)}" title="Remover">✕</button>
    `;
    grid.appendChild(row);
  });

  list.appendChild(grid);

  list.querySelectorAll('.delete-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm(`Remover "${btn.dataset.name}" e todos os seus registros?`)) return;
      try {
        if (isConfigured) await dbDeleteMember(btn.dataset.id);
        else {
          members = members.filter(m => m.id !== btn.dataset.id);
          logs    = logs.filter(l => l.memberId !== btn.dataset.id);
          lsSave(); renderAll();
        }
      } catch (e) { showAlert('Erro ao remover membro.'); console.error(e); }
    });
  });
}

/* ---- Render: Member Select ------------------------------- */
function renderMemberSelect() {
  const sel = document.getElementById('reg-member');
  const cur = sel.value;
  sel.innerHTML = '<option value="">— Selecione —</option>';

  [...members]
    .sort((a,b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }))
    .forEach(m => {
      const opt = document.createElement('option');
      opt.value = m.id; opt.textContent = m.name;
      if (m.id === cur) opt.selected = true;
      sel.appendChild(opt);
    });

  const noM  = document.getElementById('register-no-members');
  const form = document.getElementById('register-form');
  if (members.length === 0) {
    noM.classList.remove('hidden'); form.classList.add('hidden');
  } else {
    noM.classList.add('hidden'); form.classList.remove('hidden');
  }
}

/* ---- Render: Logs ---------------------------------------- */
function renderLogs() {
  const list = document.getElementById('log-list');
  if (logs.length === 0) {
    list.innerHTML = '<div class="empty-state">Nenhum registro ainda.</div>';
    return;
  }
  list.innerHTML = '';
  logs.slice(0, 50).forEach(l => {
    const row = document.createElement('div');
    row.className = 'log-entry';
    let dateStr = l.date || '';
    if (dateStr.includes('-')) {
      const [y,mo,d] = dateStr.split('-');
      dateStr = `${d}/${mo}/${y}`;
    }
    row.innerHTML = `
      <span class="log-date">${escHtml(dateStr)}</span>
      <span class="log-member">${escHtml(l.member)}</span>
      <div class="log-vals">
        <div class="log-val"><span class="lv">M </span><span class="ln">${l.m||0}</span></div>
        <div class="log-val"><span class="lv">D </span><span class="ln red">${l.d||0}</span></div>
        <div class="log-val"><span class="lv">O </span><span class="ln">${l.o||0}</span></div>
        <span class="absent-badge ${l.absent?'absent-yes':'absent-no'}">${l.absent?'Faltou':'Presente'}</span>
      </div>
      <button class="delete-btn" data-id="${escHtml(l.id)}" title="Remover">✕</button>
    `;
    list.appendChild(row);
  });
  list.querySelectorAll('.delete-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      try {
        if (isConfigured) await dbDeleteLog(btn.dataset.id);
        else { logs = logs.filter(l => l.id !== btn.dataset.id); lsSave(); renderAll(); }
      } catch (e) { showAlert('Erro ao remover registro.'); console.error(e); }
    });
  });
}

/* ---- Render: Ranking ------------------------------------- */
function renderRanking() {
  const podiumWrap = document.getElementById('podium-wrap');
  const restCard   = document.getElementById('rest-card');
  const restList   = document.getElementById('rest-list');
  const fullCard   = document.getElementById('full-stats-card');
  const fullList   = document.getElementById('full-stats-list');

  if (members.length === 0) {
    podiumWrap.innerHTML = '<div class="empty-state">Nenhum dado disponível para o ranking.</div>';
    restCard.style.display = fullCard.style.display = 'none';
    return;
  }

  const ranking = members
    .map(m => ({ ...m, ...getStats(m) }))
    .sort((a, b) => b.totalD - a.totalD);

  const top3 = ranking.slice(0, 3);
  const rest = ranking.slice(3);

  const podiumOrder = [];
  if (top3[1]) podiumOrder.push({ ...top3[1], place: 2 });
  if (top3[0]) podiumOrder.push({ ...top3[0], place: 1 });
  if (top3[2]) podiumOrder.push({ ...top3[2], place: 3 });

  podiumWrap.innerHTML = '';
  podiumOrder.forEach(p => {
    const div = document.createElement('div');
    div.className = `podium-place place-${p.place}`;
    const crown = p.place === 1 ? '<span class="podium-crown">👑</span>' : '';
    const label = p.place === 1 ? '1°' : p.place === 2 ? '2°' : '3°';
    div.innerHTML = `
      <div class="podium-avatar-wrap">
        ${crown}
        <div class="podium-avatar">${escHtml(p.name.charAt(0).toUpperCase())}</div>
      </div>
      <div class="podium-pname">${escHtml(p.name.split(' ')[0])}</div>
      <div class="podium-score"><span>${p.totalD}</span> versículos</div>
      <div class="podium-block">${label}</div>
    `;
    podiumWrap.appendChild(div);
  });

  if (rest.length > 0) {
    restCard.style.display = '';
    restList.innerHTML = '';
    rest.forEach((p, i) => {
      const item = document.createElement('div');
      item.className = 'ranking-item';
      item.innerHTML = `
        <span class="rank-num">${i+4}°</span>
        <span class="rank-name">${escHtml(p.name)}</span>
        <div class="rank-score-col">
          <div class="rank-score">${p.totalD}</div>
          <div class="rank-sublabel">versículos</div>
        </div>
      `;
      restList.appendChild(item);
    });
  } else { restCard.style.display = 'none'; }

  fullCard.style.display = '';
  fullList.innerHTML = '';
  ranking.forEach((p, i) => {
    const row = document.createElement('div');
    row.className = 'member-row';
    row.innerHTML = `
      <div style="display:flex;align-items:center;gap:14px;">
        <span style="font-family:'Cinzel',serif;color:var(--text-dim);font-size:13px;">${i+1}°</span>
        <span class="member-name">${escHtml(p.name)}</span>
      </div>
      <div class="member-stats">
        <div class="stat-badge"><span class="stat-value">${p.totalM}</span><span class="stat-label">M</span></div>
        <div class="stat-badge"><span class="stat-value highlight">${p.totalD}</span><span class="stat-label">D</span></div>
        <div class="stat-badge"><span class="stat-value">${p.totalO}</span><span class="stat-label">O</span></div>
        <div class="stat-badge"><span class="stat-value">${p.absences}</span><span class="stat-label">Faltas</span></div>
      </div>
    `;
    fullList.appendChild(row);
  });
}

/* ---- Render All ------------------------------------------ */
function renderAll() {
  renderMembers();
  renderMemberSelect();
  renderLogs();
  renderRanking();
}

/* ---- Tabs ------------------------------------------------ */
function initTabs() {
  document.querySelectorAll('.tab').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(s => s.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
    });
  });
}

/* ---- Add Member ------------------------------------------ */
function initAddMember() {
  const input = document.getElementById('new-name');
  const btn   = document.getElementById('btn-add-member');
  const doAdd = async () => {
    const name = input.value.trim();
    if (!name) return showAlert('Digite um nome válido.');
    if (members.find(m => m.name.toLowerCase() === name.toLowerCase()))
      return showAlert('Este nome já está cadastrado.');
    btn.disabled = true;
    try {
      if (isConfigured) {
        await dbAddMember(name);
      } else {
        members.push({ id: 'ls_' + Date.now(), name, createdAt: Date.now() });
        lsSave(); renderAll();
      }
      input.value = '';
      showAlert(`${name} cadastrado(a)!`, 'success');
    } catch (e) { showAlert('Erro ao cadastrar. Verifique a conexão.'); console.error(e); }
    finally { btn.disabled = false; }
  };
  btn.addEventListener('click', doAdd);
  input.addEventListener('keydown', e => { if (e.key === 'Enter') doAdd(); });
}

/* ---- Attendance ------------------------------------------ */
function initAttendance() {
  document.getElementById('btn-present').addEventListener('click', () => {
    isAbsent = false;
    document.getElementById('btn-present').className = 'toggle-btn selected-present';
    document.getElementById('btn-absent').className  = 'toggle-btn';
  });
  document.getElementById('btn-absent').addEventListener('click', () => {
    isAbsent = true;
    document.getElementById('btn-absent').className  = 'toggle-btn selected-absent';
    document.getElementById('btn-present').className = 'toggle-btn';
  });
}

/* ---- Save Log -------------------------------------------- */
function initSaveLog() {
  const btn = document.getElementById('btn-save-log');
  btn.addEventListener('click', async () => {
    const memberId = document.getElementById('reg-member').value;
    const date     = document.getElementById('reg-date').value;
    const m        = Number(document.getElementById('reg-m').value) || 0;
    const d        = Number(document.getElementById('reg-d').value) || 0;
    const o        = Number(document.getElementById('reg-o').value) || 0;
    if (!memberId) return showAlert('Selecione um membro.');
    if (!date)     return showAlert('Informe a data.');
    const memberObj = members.find(mb => mb.id === memberId);
    if (!memberObj) return showAlert('Membro não encontrado.');
    btn.disabled = true;
    try {
      const entry = { memberId, member: memberObj.name, date, m, d, o, absent: isAbsent };
      if (isConfigured) {
        await dbAddLog(entry);
      } else {
        logs.unshift({ ...entry, id: 'ls_' + Date.now(), createdAt: Date.now() });
        lsSave(); renderAll();
      }
      document.getElementById('reg-m').value = 0;
      document.getElementById('reg-d').value = 0;
      document.getElementById('reg-o').value = 0;
      isAbsent = false;
      document.getElementById('btn-present').className = 'toggle-btn selected-present';
      document.getElementById('btn-absent').className  = 'toggle-btn';
      showAlert('Registro salvo!', 'success');
    } catch (e) { showAlert('Erro ao salvar. Verifique a conexão.'); console.error(e); }
    finally { btn.disabled = false; }
  });
}

/* ---- Data Management ------------------------------------- */
function initDataManagement() {
  document.getElementById('btn-export').addEventListener('click', () => {
    const payload = {
      version: 1, exportedAt: new Date().toISOString(),
      members: members.map(m => ({ id: m.id, name: m.name })),
      logs: logs.map(l => ({ id: l.id, memberId: l.memberId, member: l.member, date: l.date, m: l.m, d: l.d, o: l.o, absent: l.absent })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = `mdo-danca-${new Date().toLocaleDateString('pt-BR').replace(/\//g,'-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showAlert('Cópia exportada!', 'success');
  });

  document.getElementById('btn-clear').addEventListener('click', async () => {
    if (!confirm('Isso apagará TODOS os dados para todos os usuários. Tem certeza?')) return;
    if (!confirm('Confirme novamente: apagar TUDO?')) return;
    try {
      if (isConfigured) await dbClearAll();
      else {
        members = []; logs = [];
        localStorage.removeItem('vd-members');
        localStorage.removeItem('vd-logs');
        renderAll();
      }
      showAlert('Todos os dados foram apagados.', 'error');
    } catch (e) { showAlert('Erro ao limpar dados.'); console.error(e); }
  });
}

/* ---- Theme Toggle ---------------------------------------- */
function initTheme() {
  const btn   = document.getElementById('btn-theme');
  const icon  = btn.querySelector('.theme-icon');
  const label = btn.querySelector('.theme-label');
  applyTheme(localStorage.getItem('vd-theme') || 'dark');
  btn.addEventListener('click', () => {
    applyTheme(document.body.classList.contains('light') ? 'dark' : 'light');
  });
  function applyTheme(theme) {
    document.body.classList.toggle('light', theme === 'light');
    icon.textContent  = theme === 'light' ? '🌙' : '☀';
    label.textContent = theme === 'light' ? 'Tema Escuro' : 'Tema Claro';
    localStorage.setItem('vd-theme', theme);
  }
}

/* ---- Boot ------------------------------------------------ */
document.addEventListener('DOMContentLoaded', () => {
  initTheme();
  initDate();
  initTabs();
  initAddMember();
  initAttendance();
  initSaveLog();
  initDataManagement();

  if (checkConfig()) {
    document.getElementById('loading-text').textContent = 'Conectando ao banco de dados…';
    try {
      initFirebase();
      startListeners();
      /* App aparece após 1s ou quando chegar o primeiro dado */
      let shown = false;
      const show = () => { if (!shown) { shown = true; hideLoading('Conectado!'); } };
      setTimeout(show, 1200);
      db.ref('members').once('value').then(show).catch(show);
    } catch (e) {
      console.error(e);
      hideLoading('Erro na conexão');
      setStatus('❌ Erro — verifique o firebase-config.js', 'dot-error');
    }
  } else {
    document.getElementById('config-banner').classList.remove('hidden');
    lsLoad();
    renderAll();
    hideLoading('Modo local');
    setStatus('⚠ Firebase não configurado — dados só neste dispositivo', 'dot-offline');
  }
});
