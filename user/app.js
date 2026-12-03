// 세이프체크 — 사용자(시민) 앱
(function () {
  const { FACILITIES, CHECKS, MAX_SCORE, esc, level, levelShort, levelClass, levelColor, fmt, toast, copyText, uuid, reportText } = window.SC;
  const API = window.SafeAPI;
  const CFG = window.SAFECHECK_CONFIG;
  const DRAFT_KEY = 'safecheck-draft-v2';
  const MINE_KEY = 'safecheck-my-reports';

  let S = { step: 1, facility: '', address: '', memo: '', loc: null, checked: [] }; // loc: {lat,lng,source}
  try { const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); if (d && typeof d === 'object') S = { ...S, ...d }; } catch (e) { }
  const save = () => { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(S)); } catch (e) { } };
  let photos = []; // {url,file}
  let submitting = false, submitted = null, mine = [];
  const myIds = () => { try { const v = JSON.parse(localStorage.getItem(MINE_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } };

  const total = () => CHECKS.filter(c => S.checked.includes(c.id)).reduce((a, c) => a + c.score, 0);
  const current = () => ({
    facility: S.facility, address: S.address, memo: S.memo, lat: S.loc ? S.loc.lat : null, lng: S.loc ? S.loc.lng : null,
    labels: CHECKS.filter(c => S.checked.includes(c.id)).map(c => c.label), score: total(), photo_count: photos.length
  });

  /* ---------- 지도 (2단계 위치 선택) ---------- */
  const mapHost = document.createElement('div'); mapHost.id = 'pick-map';
  let map = null, marker = null;
  function ensureMap() {
    const slot = document.getElementById('map-slot');
    if (!slot || !window.L) return;
    slot.appendChild(mapHost);
    if (!map) {
      map = L.map(mapHost, { zoomControl: true, attributionControl: true });
      L.tileLayer(CFG.TILE_URL, { maxZoom: 19, attribution: CFG.TILE_ATTRIBUTION }).addTo(map);
      map.on('click', e => setLoc(e.latlng.lat, e.latlng.lng, 'map', false));
    }
    setTimeout(() => {
      map.invalidateSize();
      if (S.loc) { map.setView([S.loc.lat, S.loc.lng], Math.max(map.getZoom() || 0, 17)); placeMarker(); }
      else if (!map._loaded) map.setView(CFG.DEFAULT_CENTER, CFG.DEFAULT_ZOOM);
    }, 0);
  }
  function placeMarker() {
    if (!map || !S.loc) { if (marker) { marker.remove(); marker = null; } return; }
    const ll = [S.loc.lat, S.loc.lng];
    if (!marker) {
      marker = L.marker(ll, { draggable: true, title: '신고 위치' }).addTo(map);
      marker.on('dragend', () => { const p = marker.getLatLng(); setLoc(p.lat, p.lng, 'map', false); });
    } else marker.setLatLng(ll);
  }
  function setLoc(lat, lng, source, center) {
    S.loc = { lat: +lat.toFixed(7), lng: +lng.toFixed(7), source };
    save(); placeMarker(); if (center && map) map.setView([lat, lng], 17);
    const t = document.getElementById('loc-text'); if (t) t.innerHTML = locText();
  }
  const locText = () => S.loc
    ? `${S.loc.source === 'gps' ? 'GPS' : '지도 선택'} · 위도 ${S.loc.lat.toFixed(5)}, 경도 ${S.loc.lng.toFixed(5)} <button data-act="clearloc">지우기</button>`
    : '지도를 눌러 공사현장 위치를 찍거나, 현재 위치를 가져오세요.';

  function getGPS() {
    if (!navigator.geolocation) { toast('이 브라우저에서는 위치 기능을 사용할 수 없습니다. 지도를 눌러 위치를 찍어주세요.'); return; }
    toast('현재 위치를 확인하는 중…');
    navigator.geolocation.getCurrentPosition(
      p => { setLoc(p.coords.latitude, p.coords.longitude, 'gps', true); toast(`현재 위치를 가져왔습니다 (오차 약 ${Math.round(p.coords.accuracy)}m). 핀을 끌어 정확히 맞출 수 있어요.`); },
      () => toast('위치 권한이 없어 가져오지 못했습니다. 지도를 눌러 직접 위치를 찍어주세요.'),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
  }

  async function fillAddress() {
    if (!S.loc) { toast('먼저 지도에서 위치를 찍어주세요.'); return; }
    try {
      const u = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&accept-language=ko&lat=${S.loc.lat}&lon=${S.loc.lng}`;
      const r = await fetch(u, { headers: { 'Accept': 'application/json' } });
      const j = await r.json();
      if (j && j.display_name) {
        const parts = String(j.display_name).split(',').map(s => s.trim()).filter(s => s && s !== '대한민국' && !/^\d{5}$/.test(s));
        S.address = parts.reverse().join(' ') + (S.address ? ` (${S.address})` : '');
        save(); const el = document.getElementById('address-input'); if (el) el.value = S.address;
        toast('지도 위치의 주소를 넣었습니다. 시설 이름 등을 덧붙여 주세요.');
      } else toast('이 위치의 주소를 찾지 못했습니다.');
    } catch (e) { toast('주소를 불러오지 못했습니다. 직접 입력해주세요.'); }
  }

  /* ---------- 화면 ---------- */
  function header() {
    return `<header class="header">
      <p class="eyebrow">시민 목격형 안전점검</p>
      <h1>세이프체크</h1>
      <p class="header-desc">소규모 취약시설 주변 건설현장 위험요소 기록 앱</p>
      ${S.step > 1 ? `<div class="steps" aria-label="${S.step - 1}/4단계">${[2, 3, 4, 5].map(i => `<i class="${i <= S.step ? 'on' : ''}"></i>`).join('')}</div>` : ''}
    </header>${API.mode === 'demo' ? `<div class="demo">데모 모드 · 이 기기에만 저장됩니다</div>` : ''}`;
  }
  const nav = (next = '다음') => `<div class="bottom-buttons"><button data-act="prev">이전</button><button class="primary-button" data-act="next">${next}</button></div>`;

  function mineCard() {
    if (!mine.length) return '';
    return `<section class="card"><h3>내 신고 현황</h3><p>이 기기에서 접수한 신고의 처리 상태입니다.</p><ul class="mine">${mine.slice(0, 8).map(r =>
      `<li><span>${esc(r.facility || '시설 미선택')} · <span class="lvb ${levelClass(r.score)}">${levelShort(r.score)}</span><small>${fmt(r.created_at)}</small></span><span class="badge st-${esc(r.status)}">${esc(r.status)}</span></li>`).join('')}</ul></section>`;
  }

  function screen() {
    const n = total();
    if (S.step === 1) return `<main class="screen">
      <section class="card"><h2>취약시설 주변 건설현장 위험요소를 간단히 기록하세요.</h2>
      <p>사진, 위치, 체크리스트로 신고를 접수하고 안전신문고용 문구도 자동으로 만들어 드립니다.</p></section>
      <section class="card"><h3>점검 대상</h3><p>어린이집, 노인복지시설, 장애인복지시설, 전통시장, 지하보도, 육교 등 주변 소규모 건설현장</p></section>
      ${mineCard()}
      <button class="primary-button" data-act="next">위험요소 체크 시작하기</button>
      ${(S.checked.length || S.address || S.memo || S.facility || S.loc) ? `<button class="secondary-button" data-act="reset">작성 중인 내용 지우기</button>` : ''}
    </main>`;
    if (S.step === 2) return `<main class="screen">
      <h2>시설과 위치를 알려주세요</h2>
      <p class="description">공사현장이 어떤 취약시설 주변에 있는지 선택합니다.</p>
      <div class="grid">${FACILITIES.map(f => `<button class="select-card ${S.facility === f ? 'active' : ''}" data-facility="${esc(f)}" aria-pressed="${S.facility === f}">${esc(f)}</button>`).join('')}</div>
      <div class="map-label">공사현장 위치 <small>지도를 누르거나 핀을 끌어 조정</small></div>
      <div id="map-slot"></div>
      <div class="map-row"><button data-act="gps">현재 위치 가져오기</button><button data-act="addr">위치로 주소 채우기</button></div>
      <p class="location-text" id="loc-text">${locText()}</p>
      <label class="input-label">주소 또는 위치 설명
        <input id="address-input" value="${esc(S.address)}" placeholder="예: ○○어린이집 정문 앞 공사현장" autocomplete="street-address" />
      </label>
      ${nav()}
    </main>`;
    if (S.step === 3) return `<main class="screen">
      <h2>위험요소를 체크하세요</h2>
      <p class="description">시민이 눈으로 확인 가능한 항목만 선택합니다.</p>
      <div class="checklist">${CHECKS.map(c => {
        const on = S.checked.includes(c.id); return `<button class="check-item ${on ? 'checked' : ''}" data-check-id="${c.id}" aria-pressed="${on}">
        <span class="box">${on ? '✓' : ''}</span><span class="category">${esc(c.category)}</span><span>${esc(c.label)}</span><strong>${c.score}점</strong></button>`;
      }).join('')}</div>
      <div class="card score-box"><div class="score-row"><p>현재 점수</p><strong>${n}점 / ${level(n)}</strong></div>
      <div class="meter"><b style="width:${Math.min(100, n / MAX_SCORE * 100)}%;background:${levelColor(n)}"></b></div></div>
      ${nav()}
    </main>`;
    if (S.step === 4) return `<main class="screen">
      <h2>사진과 메모를 추가하세요</h2>
      <p class="description">사진은 최대 3장까지 첨부합니다.</p>
      <label class="photo-box">사진 촬영 또는 첨부
        <input id="photo-input" type="file" accept="image/*" capture="environment" multiple ${photos.length >= 3 ? 'disabled' : ''} />
      </label>
      ${photos.length ? `<div class="thumbs">${photos.map((p, i) => `<div><img src="${p.url}" alt="첨부 사진 ${i + 1}"><button data-del="${i}" aria-label="사진 ${i + 1} 삭제">✕</button></div>`).join('')}</div>` : ''}
      <p class="description" style="margin-top:10px">첨부된 사진: ${photos.length}장 / 3장</p>
      <label class="input-label">상세 메모
        <textarea id="memo-input" placeholder="예: 어린이집 앞 보도와 공사 차량 진입로가 겹쳐 보입니다.">${esc(S.memo)}</textarea>
      </label>
      ${nav('결과 보기')}
    </main>`;
    const isDone = submitted && submitted.sig === sig();
    return `<main class="screen">
      <h2>점검 결과</h2>
      <section class="card result-card ${levelClass(n)}"><p>위험도</p><strong>${level(n)}</strong><span>${n}점</span></section>
      ${isDone ? `<section class="card done-card"><strong>신고가 접수되었습니다</strong><p>처리 상태는 처음 화면의 ‘내 신고 현황’에서 확인할 수 있습니다.</p></section>` : ''}
      <section class="card report-box"><h3>신고 문구</h3><pre id="report">${esc(reportText(current()))}</pre></section>
      <button class="primary-button" data-act="submit" ${submitting || isDone ? 'disabled' : ''}>${submitting ? '접수하는 중…' : isDone ? '접수 완료' : '세이프체크에 신고 접수'}</button>
      <button class="secondary-button" data-act="copy">신고 문구 복사하기</button>
      <a class="secondary-button" href="https://www.safetyreport.go.kr" target="_blank" rel="noopener">안전신문고로 이동</a>
      <p class="link-note">안전신문고에도 함께 신고하려면 문구를 붙여넣고 사진을 첨부하세요.</p>
      <div class="bottom-buttons"><button data-act="prev">이전</button><button data-act="home">처음으로</button></div>
    </main>`;
  }
  const sig = () => JSON.stringify([S.facility, S.address, S.memo, S.checked.slice().sort(), S.loc, photos.length]);

  function render() {
    if (mapHost.parentNode) mapHost.parentNode.removeChild(mapHost); // 지도는 유지한 채 다시 그리기
    document.getElementById('app').innerHTML = `<div class="phone">${header()}${screen()}</div>`;
    if (S.step === 2) ensureMap();
    save();
  }
  function go(step) { S.step = Math.max(1, Math.min(5, step)); render(); window.scrollTo(0, 0); if (S.step === 1) refreshMine(); }
  function resetAll() { photos.forEach(p => URL.revokeObjectURL(p.url)); photos = []; submitted = null; S = { step: 1, facility: '', address: '', memo: '', loc: null, checked: [] }; if (marker) { marker.remove(); marker = null; } render(); window.scrollTo(0, 0); }

  async function submit() {
    if (submitting) return;
    if (!S.checked.length && !S.memo.trim()) { toast('위험요소를 하나 이상 체크하거나 메모를 남겨주세요.'); return; }
    if (!S.loc && !S.address.trim()) { toast('위치를 지도에 찍거나 주소를 입력해주세요.'); return; }
    submitting = true; render();
    try {
      const id = uuid();
      const row = {
        id, facility: S.facility || null, address: S.address.trim() || null,
        lat: S.loc ? S.loc.lat : null, lng: S.loc ? S.loc.lng : null, loc_source: S.loc ? S.loc.source : null,
        checked: S.checked.slice(), labels: CHECKS.filter(c => S.checked.includes(c.id)).map(c => c.label),
        score: total(), memo: S.memo.trim() || null, photo_count: photos.length
      };
      const res = await API.submitReport(row, photos.map(p => p.file));
      const ids = myIds(); ids.unshift(id); localStorage.setItem(MINE_KEY, JSON.stringify(ids.slice(0, 50)));
      submitted = { sig: sig(), id };
      toast(res.photoFail ? `접수되었습니다. 사진 ${res.photoFail}장은 올리지 못했습니다.` : '신고가 접수되었습니다.');
    } catch (e) {
      console.error(e);
      toast('접수하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해주세요.');
    } finally { submitting = false; render(); }
  }

  async function refreshMine() {
    const ids = myIds(); if (!ids.length) { mine = []; return; }
    try {
      const rows = await API.myStatuses(ids);
      const order = new Map(ids.map((id, i) => [id, i]));
      mine = rows.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
      if (S.step === 1) render();
    } catch (e) { }
  }

  /* ---------- 이벤트 ---------- */
  const app = document.getElementById('app');
  app.addEventListener('input', e => {
    if (e.target.id === 'address-input') { S.address = e.target.value; save(); }
    if (e.target.id === 'memo-input') { S.memo = e.target.value; save(); }
  });
  app.addEventListener('change', e => {
    if (e.target.id !== 'photo-input') return;
    const files = [...(e.target.files || [])].filter(f => f.type.startsWith('image/'));
    const room = 3 - photos.length;
    files.slice(0, room).forEach(f => photos.push({ url: URL.createObjectURL(f), file: f }));
    if (files.length > room) toast('사진은 최대 3장까지 첨부할 수 있습니다.');
    render();
  });
  app.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.facility) { S.facility = S.facility === b.dataset.facility ? '' : b.dataset.facility; render(); return; }
    if (b.dataset.checkId) { const id = Number(b.dataset.checkId); S.checked = S.checked.includes(id) ? S.checked.filter(x => x !== id) : [...S.checked, id]; const y = scrollY; render(); scrollTo(0, y); return; }
    if (b.dataset.del) { const i = Number(b.dataset.del); URL.revokeObjectURL(photos[i].url); photos.splice(i, 1); render(); return; }
    switch (b.dataset.act) {
      case 'next': go(S.step + 1); break;
      case 'prev': go(S.step - 1); break;
      case 'home': resetAll(); refreshMine(); break;
      case 'reset': resetAll(); toast('작성 중인 내용을 지웠습니다.'); break;
      case 'gps': getGPS(); break;
      case 'addr': fillAddress(); break;
      case 'clearloc': S.loc = null; save(); placeMarker(); { const t = document.getElementById('loc-text'); if (t) t.innerHTML = locText(); } break;
      case 'copy': copyText(reportText(current())).then(ok => toast(ok ? '신고 문구가 복사되었습니다.' : '복사가 막혀 있어요. 문구를 길게 눌러 복사해주세요.')); break;
      case 'submit': submit(); break;
    }
  });

  render();
  refreshMine();
  setInterval(() => { if (S.step === 1 && document.visibilityState === 'visible') refreshMine(); }, 30000);
})();
