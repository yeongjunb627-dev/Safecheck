// 세이프체크 — 관리자 앱
(function () {
  const { FACILITIES, STATES, esc, level, levelShort, levelClass, levelColor, fmt, toast, copyText, reportText } = window.SC;
  const API = window.SafeAPI;
  const CFG = window.SAFECHECK_CONFIG;
  const $ = id => document.getElementById(id);

  let reports = [];
  let F = { q: '', state: '전체', lv: '전체', fac: '전체', sort: 'new' };
  let selId = null, noteDraft = {}, picking = false, confirmDel = false, loaded = false, busy = false;
  let unsub = null;

  /* ---------- 지도 ---------- */
  let map = null, layer = null, pickMarker = null;
  const markers = new Map();
  function initMap() {
    if (map) return;
    map = L.map('map', { zoomControl: true });
    L.tileLayer(CFG.TILE_URL, { maxZoom: 19, attribution: CFG.TILE_ATTRIBUTION }).addTo(map);
    map.setView(CFG.DEFAULT_CENTER, CFG.DEFAULT_ZOOM);
    layer = L.featureGroup().addTo(map);
    map.on('click', e => { if (picking && selId) saveLocation(selId, e.latlng.lat, e.latlng.lng); });
    map.on('popupopen', e => {
      const b = e.popup.getElement().querySelector('[data-open]');
      if (b) b.addEventListener('click', () => select(b.dataset.open, false));
    });
    window.addEventListener('resize', () => map.invalidateSize());
  }
  const hasLoc = r => r.lat != null && r.lng != null;

  function drawMarkers(fit) {
    if (!map) return;
    layer.clearLayers(); markers.clear();
    const list = filtered();
    // 위험도가 높은 것이 위에 오도록 낮은 것부터 그림
    [...list].filter(hasLoc).sort((a, b) => a.score - b.score).forEach(r => {
      const sel = r.id === selId;
      const done = ['완료', '반려'].includes(r.status);
      const m = L.circleMarker([r.lat, r.lng], {
        radius: sel ? 13 : 9, color: sel ? '#0f172a' : '#fff', weight: sel ? 3 : 2,
        fillColor: levelColor(r.score), fillOpacity: done ? 0.4 : 0.95
      });
      m.bindPopup(`<div class="pop"><b>${esc(r.facility || '시설 미선택')} · ${esc(levelShort(r.score))} ${r.score}점</b>
        <span>${esc(r.address || '주소 미입력')}</span><span>${esc(r.status)} · ${fmt(r.created_at)}</span>
        <button data-open="${esc(r.id)}">상세 보기</button></div>`);
      m.on('click', () => { if (!picking) select(r.id, false); });
      m.addTo(layer); markers.set(r.id, m);
      if (sel) m.bringToFront();
    });
    const nl = list.filter(r => !hasLoc(r)).length;
    $('noloc').textContent = nl ? `위치 없는 신고 ${nl}건 (목록에서 위치 지정 가능)` : `지도 표시 ${list.length}건`;
    if (fit) fitAll();
  }
  function fitAll() {
    const pts = filtered().filter(hasLoc).map(r => [r.lat, r.lng]);
    if (!pts.length) { map.setView(CFG.DEFAULT_CENTER, CFG.DEFAULT_ZOOM); return; }
    if (pts.length === 1) map.setView(pts[0], 16);
    else map.fitBounds(pts, { padding: [40, 40], maxZoom: 16 });
  }

  /* ---------- 데이터 ---------- */
  function filtered() {
    const q = F.q.trim().toLowerCase();
    const list = reports.filter(r => {
      if (F.state === '처리중' && !['검토중', '조치요청'].includes(r.status)) return false;
      if (!['전체', '처리중'].includes(F.state) && r.status !== F.state) return false;
      if (F.lv !== '전체' && levelShort(r.score) !== F.lv) return false;
      if (F.fac !== '전체' && r.facility !== F.fac) return false;
      if (q && !`${r.address} ${r.detail} ${r.memo} ${r.facility} ${r.dept} ${r.summary} ${r.labels.join(' ')} ${r.admin_note}`.toLowerCase().includes(q)) return false;
      return true;
    });
    const t = r => new Date(r.created_at).getTime() || 0;
    list.sort(F.sort === 'score' ? (a, b) => b.score - a.score || t(b) - t(a) : F.sort === 'old' ? (a, b) => t(a) - t(b) : (a, b) => t(b) - t(a));
    return list;
  }

  let firstLoad = true;
  async function load() {
    try {
      reports = await API.listReports(); loaded = true;
      if (selId && !reports.some(r => r.id === selId)) selId = null;
      renderAll(firstLoad); firstLoad = false;
    } catch (e) { console.error(e); setNotice('신고 데이터를 불러오지 못했습니다. 인터넷 연결이나 권한을 확인해주세요.'); }
  }

  /* ---------- 화면 ---------- */
  function setNotice(html) { $('notice').innerHTML = html ? `<div class="notice"><span>${html}</span></div>` : ''; }

  function renderKpis() {
    const c = s => reports.filter(r => r.status === s).length;
    const urgent = reports.filter(r => r.score >= 5 && !['완료', '반려'].includes(r.status)).length;
    const k = (key, label, v, cls = '') => `<button class="kpi ${cls} ${F.state === key && F.lv === '전체' ? 'on' : ''}" data-kpi="${key}"><span>${label}</span><b>${v}</b></button>`;
    $('kpis').innerHTML = k('전체', '전체 신고', reports.length) + k('접수', '신규 접수', c('접수')) +
      k('처리중', '처리 중', c('검토중') + c('조치요청')) + k('완료', '완료', c('완료')) +
      `<button class="kpi urgent ${F.lv === '긴급' ? 'on' : ''}" data-kpi="urgent"><span>미처리 긴급(5점)</span><b>${urgent}</b></button>`;
  }
  function renderFilters() {
    const opt = (arr, v) => arr.map(x => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('');
    $('f-state').innerHTML = opt(['전체', '처리중', ...STATES], F.state);
    $('f-lv').innerHTML = opt(['전체', '긴급', '확인 필요', '주의', '경미'], F.lv);
    $('f-fac').innerHTML = opt(['전체', ...FACILITIES], F.fac);
    $('f-sort').value = F.sort;
  }

  function renderList() {
    const list = filtered();
    if (!loaded) return `<div class="empty">신고를 불러오는 중…</div>`;
    if (!list.length) return `<div class="empty">${reports.length ? '조건에 맞는 신고가 없습니다.' : '아직 접수된 신고가 없습니다.<br>사용자 앱에서 신고를 접수하면 여기와 지도에 바로 나타납니다.'}</div>`;
    return `<div class="list-head"><span>${list.length}건</span><button class="btn sm" data-act="csv">CSV 내보내기</button></div>` +
      list.map(r => `<button class="ritem ${levelClass(r.score)}" data-rid="${esc(r.id)}">
        <b>${esc(r.facility || '유형 미선택')} · ${esc(r.address || '주소 미입력')}${r.detail ? ' ' + esc(r.detail) : ''}</b><span class="badge st-${esc(r.status)}">${esc(r.status)}</span>
        <small>${fmt(r.created_at)} · 점검항목 ${(r.items.length || r.labels.length)}건 · 사진 ${r.photo_count}장 ${hasLoc(r) ? '' : '· <span class="nol">위치 없음</span>'}</small>
        <span class="lvb ${levelClass(r.score)}">${levelShort(r.score)} ${r.score}점</span></button>`).join('');
  }

  function renderDetail(r) {
    const note = noteDraft[r.id] ?? r.admin_note;
    const hist = (r.status_history || []).slice(-10).reverse();
    const src = { gps: 'GPS', map: '신고자 직접 입력', admin: '관리자 지정', address: '주소 검색', ip: '인터넷 접속 위치 · 수 km 오차 가능' }[r.loc_source] || '';
    const kakao = hasLoc(r) ? `https://map.kakao.com/link/map/${encodeURIComponent((r.facility || '신고') + ' 위치')},${r.lat},${r.lng}` : '';
    const naver = hasLoc(r) ? `https://map.naver.com/p?c=${r.lng},${r.lat},18,0,0,0,dh` : '';
    return `<div class="detail">
      <button class="back" data-act="back">← 목록으로</button>
      <h2>${esc(r.facility || '유형 미선택')} 신고</h2>
      <span class="badge st-${esc(r.status)}">${esc(r.status)}</span> <span class="lvb ${levelClass(r.score)}">${esc(level(r.score))} · ${r.score}점</span>
      <dl class="dl">
        <dt>접수일시</dt><dd>${fmt(r.created_at)}</dd>
        <dt>분류</dt><dd>${esc(r.group_name ? r.group_name + ' · ' : '')}${esc(r.facility || '미선택')}${r.dept ? ' → ' + esc(r.dept) : ''}</dd>
        <dt>주소</dt><dd>${esc(r.address || '주소 미입력')}</dd>
        ${r.detail ? `<dt>상세 위치</dt><dd>${esc(r.detail)}</dd>` : ''}
        <dt>좌표</dt><dd>${hasLoc(r) ? `${r.lat.toFixed(6)}, ${r.lng.toFixed(6)}${src ? ` (${esc(src)})` : ''}<br><a href="${kakao}" target="_blank" rel="noopener">카카오맵</a> · <a href="${naver}" target="_blank" rel="noopener">네이버지도</a>` : '위치 없음'}</dd>
        <dt>시민 설명</dt><dd>${esc(r.memo || '없음')}</dd>
        ${r.summary ? `<dt>AI 요약</dt><dd>${esc(r.summary)}${r.ai_used ? ` <small style="color:var(--muted)">(${esc(r.ai_used)})</small>` : ''}</dd>` : ''}
      </dl>
      ${r.items.length ? `<h3>AI 체크리스트</h3><table class="ck"><tr><th>점검 내용</th><th>점수</th></tr>${r.items.map(i => `<tr><td>${esc(i.text)}${i.reason ? `<small>${esc(i.reason)}</small>` : ''}</td><td><span class="sc s${i.score}">${i.score}점</span></td></tr>`).join('')}</table>`
        : r.labels.length ? `<h3>위험요소</h3><ul class="items">${r.labels.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
      ${r.qa.length ? `<h3>AI 질문과 시민 답변</h3><ul class="items">${r.qa.map(x => `<li>${esc(x.q)}<br><b>${esc(x.a || '답변 없음')}</b></li>`).join('')}</ul>` : ''}
      <div class="row-btns">
        <button class="btn sm" data-act="pick">${hasLoc(r) ? '지도에서 위치 수정' : '지도에서 위치 지정'}</button>
        ${r.address ? `<button class="btn sm" data-act="geocode">주소로 위치 찾기</button>` : ''}
        ${hasLoc(r) ? `<button class="btn sm" data-act="zoom">지도에서 보기</button>` : ''}
      </div>
      <div id="gallery">${r.photo_paths.length ? `<p class="hist">사진 불러오는 중…</p>` : r.photo_count ? `<p class="hist">사진 ${r.photo_count}장 중 업로드된 사진이 없습니다.</p>` : ''}</div>
      <h3>처리 상태</h3>
      <div class="stbtns">${STATES.map(s => `<button data-setst="${s}" class="${s === r.status ? 'on' : ''}" aria-pressed="${s === r.status}">${s}</button>`).join('')}</div>
      ${hist.length ? `<ul class="hist">${hist.map(h => `<li>${fmt(h.at)} · ${esc(STATES.includes(h.state) ? h.state : '')}</li>`).join('')}</ul>` : ''}
      <h3>관리자 메모 <small style="color:var(--muted);font-weight:400">(신고자에게 보이지 않음)</small></h3>
      <textarea id="admin-note" placeholder="예: 12/4 현장 확인, 시공사에 울타리 보수 요청">${esc(note)}</textarea>
      <div class="row-btns">
        <button class="btn go" data-act="savenote">메모 저장</button>
        <button class="btn" data-act="copyone">신고 문구 복사</button>
        <button class="btn danger" data-act="del">${confirmDel ? '정말 삭제할까요? 한 번 더 누르세요' : '신고 삭제'}</button>
      </div>
    </div>`;
  }

  async function loadGallery(r) {
    if (!r.photo_paths.length) return;
    const urls = await API.photoUrls(r.photo_paths);
    const g = $('gallery'); if (!g || selId !== r.id) return;
    const ok = urls.filter(u => /^(https:|data:image\/)/.test(u));
    g.innerHTML = ok.length ? `<div class="gallery">${ok.map((u, i) => `<a href="${esc(u)}" target="_blank" rel="noopener"><img src="${esc(u)}" alt="현장 사진 ${i + 1}" loading="lazy"></a>`).join('')}</div>` : `<p class="hist">사진을 불러오지 못했습니다.</p>`;
  }

  function renderPanel() {
    const r = reports.find(x => x.id === selId);
    if (r) {
      const a = document.activeElement;
      if (a && a.id === 'admin-note') return; // 메모 입력 중엔 덮어쓰지 않음
      $('panel').innerHTML = renderDetail(r); loadGallery(r);
    } else $('panel').innerHTML = renderList();
  }
  function renderAll(fit) { renderKpis(); renderPanel(); drawMarkers(fit); }

  function select(id, center = true) {
    selId = id; confirmDel = false; setPicking(false);
    renderPanel(); drawMarkers(false);
    const r = reports.find(x => x.id === id);
    if (r && hasLoc(r) && center) map.setView([r.lat, r.lng], Math.max(map.getZoom(), 16));
    if (window.innerWidth < 1000) $('panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
    else $('panel').scrollTop = 0;
  }

  function setPicking(on) {
    picking = on; $('pick-banner').hidden = !on;
    map.getContainer().style.cursor = on ? 'crosshair' : '';
    if (!on && pickMarker) { pickMarker.remove(); pickMarker = null; }
    if (on) $('map').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  async function update(id, patch, msg) {
    if (busy) return; busy = true;
    try {
      await API.updateReport(id, patch);
      const r = reports.find(x => x.id === id); if (r) Object.assign(r, patch);
      toast(msg); renderAll(false);
    } catch (e) { console.error(e); toast('저장하지 못했습니다. 권한이나 연결을 확인해주세요.'); }
    finally { busy = false; }
  }
  function saveLocation(id, lat, lng, source = 'admin') {
    setPicking(false);
    update(id, { lat: +lat.toFixed(7), lng: +lng.toFixed(7), loc_source: source }, '신고 위치를 저장했습니다.');
  }

  async function geocode(r) {
    toast('주소로 위치를 찾는 중…');
    try {
      const u = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=kr&accept-language=ko&limit=1&q=${encodeURIComponent(r.address.replace(/\[예시\]/g, ''))}`;
      const j = await (await fetch(u, { headers: { 'Accept': 'application/json' } })).json();
      if (!j || !j[0]) { toast('주소로 위치를 찾지 못했습니다. ‘지도에서 위치 지정’을 이용해주세요.'); return; }
      const lat = +j[0].lat, lng = +j[0].lon;
      setPicking(true);
      if (pickMarker) pickMarker.remove();
      pickMarker = L.marker([lat, lng]).addTo(map)
        .bindPopup(`<div class="pop"><b>검색된 위치</b><span>${esc(j[0].display_name)}</span><button id="geo-ok">이 위치로 저장</button></div>`).openPopup();
      map.setView([lat, lng], 17);
      setTimeout(() => { const b = document.getElementById('geo-ok'); if (b) b.onclick = () => saveLocation(r.id, lat, lng, 'address'); }, 0);
      toast('검색 위치가 맞으면 ‘이 위치로 저장’, 아니면 지도에서 직접 눌러주세요.');
    } catch (e) { toast('주소 검색에 실패했습니다.'); }
  }

  function exportCSV() {
    const rows = filtered();
    const head = ['접수일시', '상태', '위험도', '점수', '분류', '유형', '이관부서', '주소', '상세위치', '위도', '경도', '점검항목', 'AI요약', '시민설명', '사진수', '관리자메모'];
    const q = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const csv = '﻿' + [head, ...rows.map(r => [fmt(r.created_at), r.status, level(r.score), r.score, r.group_name, r.facility, r.dept, r.address, r.detail, r.lat ?? '', r.lng ?? '', (r.items.length ? r.items.map(i => `${i.text}(${i.score}점)`) : r.labels).join(' / '), r.summary, r.memo, r.photo_count, r.admin_note])]
      .map(a => a.map(q).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const d = new Date(); a.download = `세이프체크_신고_${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.csv`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /* ---------- 이벤트 ---------- */
  $('panel').addEventListener('input', e => { if (e.target.id === 'admin-note' && selId) noteDraft[selId] = e.target.value; });
  $('panel').addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.rid) { select(b.dataset.rid); return; }
    const r = reports.find(x => x.id === selId);
    if (b.dataset.setst && r) {
      if (r.status === b.dataset.setst) return;
      const hist = [...(r.status_history || []), { state: b.dataset.setst, at: new Date().toISOString() }].slice(-40);
      update(r.id, { status: b.dataset.setst, status_history: hist }, `‘${b.dataset.setst}’ 상태로 변경했습니다.`); return;
    }
    switch (b.dataset.act) {
      case 'back': selId = null; setPicking(false); renderPanel(); drawMarkers(false); break;
      case 'csv': exportCSV(); break;
      case 'pick': setPicking(true); toast('지도를 눌러 위치를 지정하세요.'); break;
      case 'geocode': if (r) geocode(r); break;
      case 'zoom': if (r) { map.setView([r.lat, r.lng], 17); markers.get(r.id)?.openPopup(); $('map').scrollIntoView({ behavior: 'smooth', block: 'center' }); } break;
      case 'savenote': if (r) { const v = noteDraft[r.id] ?? r.admin_note; document.activeElement?.blur(); await update(r.id, { admin_note: v }, '메모를 저장했습니다.'); delete noteDraft[r.id]; } break;
      case 'copyone': if (r) copyText(reportText(r)).then(ok => toast(ok ? '신고 문구를 복사했습니다.' : '복사가 막혀 있습니다.')); break;
      case 'del':
        if (!r) break;
        if (!confirmDel) { confirmDel = true; renderPanel(); break; }
        try { await API.deleteReport(r.id); reports = reports.filter(x => x.id !== r.id); selId = null; confirmDel = false; toast('신고를 삭제했습니다.'); renderAll(false); }
        catch (err) { toast('삭제하지 못했습니다.'); }
        break;
    }
  });
  $('kpis').addEventListener('click', e => {
    const b = e.target.closest('[data-kpi]'); if (!b) return;
    if (b.dataset.kpi === 'urgent') { F.lv = F.lv === '긴급' ? '전체' : '긴급'; F.state = '전체'; }
    else { F.state = b.dataset.kpi; F.lv = '전체'; }
    selId = null; renderFilters(); renderAll(true);
  });
  let qt;
  $('f-q').addEventListener('input', e => { F.q = e.target.value; clearTimeout(qt); qt = setTimeout(() => { selId = null; renderAll(true); }, 250); });
  ['state', 'lv', 'fac', 'sort'].forEach(k => $('f-' + k).addEventListener('change', e => { F[k] = e.target.value; selId = null; renderAll(k !== 'sort'); renderKpis(); }));
  $('fit-btn').addEventListener('click', fitAll);
  $('pick-cancel').addEventListener('click', () => setPicking(false));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && picking) setPicking(false); });

  /* ---------- 로그인 · 시작 ---------- */
  function headRight(user) {
    $('head-right').innerHTML =
      (API.mode === 'demo' ? `<span class="chip demo">데모 모드</span><button class="btn sm ghost" id="seed">예시 신고 넣기</button><button class="btn sm ghost" id="clear">데모 데이터 지우기</button>` : '') +
      (user && API.mode !== 'demo' ? `<span class="chip">${esc(user.email || '')}</span><button class="btn sm ghost" id="logout">로그아웃</button>` : '') +
      `<a href="../user/">사용자 앱 열기</a>`;
    $('seed')?.addEventListener('click', async () => { await API.seedDemo(); await load(); fitAll(); toast('진주시 일대에 예시 신고 5건을 넣었습니다.'); });
    $('clear')?.addEventListener('click', async () => { await API.clearDemo(); selId = null; await load(); toast('데모 데이터를 모두 지웠습니다.'); });
    $('logout')?.addEventListener('click', async () => { await API.signOut(); location.reload(); });
  }

  async function startMain(user) {
    $('login').hidden = true; $('main').hidden = false;
    headRight(user); renderFilters(); initMap();
    if (API.mode === 'demo') setNotice('데모 모드입니다. 데이터가 이 브라우저에만 저장되며, 같은 주소에서 연 사용자 앱의 신고가 여기에 표시됩니다. 실제 운영은 <b>shared/config.js</b>에 Supabase 정보를 넣으세요.');
    renderAll(false);
    await load();
    if (unsub) unsub(); unsub = API.subscribe(() => load());
  }

  async function boot() {
    if (API.mode === 'demo') return startMain(null);
    const user = await API.session();
    if (user && await API.isAdmin()) return startMain(user);
    $('login').hidden = false; headRight(null);
    if (user) $('login-err').textContent = '이 계정은 관리자로 등록되어 있지 않습니다.';
  }
  $('login-form').addEventListener('submit', async e => {
    e.preventDefault(); $('login-err').textContent = '';
    try {
      const user = await API.signIn($('login-email').value.trim(), $('login-pw').value);
      if (!(await API.isAdmin())) { await API.signOut(); $('login-err').textContent = '이 계정은 관리자로 등록되어 있지 않습니다.'; return; }
      startMain(user);
    } catch (err) { $('login-err').textContent = '이메일 또는 비밀번호가 올바르지 않습니다.'; }
  });

  boot();
})();
