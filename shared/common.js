// 세이프체크 공통 상수와 도구 (사용자 앱 · 관리자 앱 공용)
(function () {
  // 사용자 앱의 시설·민원 유형 (user/index.html 의 TYPES 와 이름을 맞춰 둡니다)
  const FACILITIES = ['어린이집', '노인복지시설', '장애인복지시설', '지역아동센터', '전통시장', '소규모 교량', '육교·지하보도', '옹벽·절토사면',
    '불법 주정차', '도로 시설물 파손', '쓰레기 무단투기', '가로등 고장', '불법 현수막·광고물'];
  const CHECKS = [
    { id: 1, category: '가설울타리', label: '가설울타리가 기울어져 있거나 파손되어 있다', score: 3 },
    { id: 2, category: '가설울타리', label: '공사장 내부로 쉽게 들어갈 수 있는 틈이 있다', score: 3 },
    { id: 3, category: '낙하물', label: '상부 작업 중인데 낙하물 방지망이나 보호통로가 부족하다', score: 5 },
    { id: 4, category: '비계·가림막', label: '비계가 흔들려 보이거나 방진막이 찢어져 있다', score: 3 },
    { id: 5, category: '굴착부', label: '구덩이 주변에 안전난간, 덮개, 접근금지 표시가 부족하다', score: 5 },
    { id: 6, category: '보행안전', label: '보행자 통로와 공사 차량 동선이 분리되어 있지 않다', score: 3 },
    { id: 7, category: '공사차량', label: '후진 차량 유도자가 보이지 않는다', score: 2 },
    { id: 8, category: '자재적치', label: '철근, 파이프, 합판 등이 넘어질 듯 쌓여 있다', score: 3 },
    { id: 9, category: '전기·화재', label: '임시 전선이 바닥에 노출되어 있거나 용접 불꽃이 외부로 튄다', score: 3 },
    { id: 10, category: '안내표지', label: '공사 안내판, 비상연락처, 위험표지가 없다', score: 1 }
  ];
  const STATES = ['접수', '검토중', '조치요청', '완료', '반려'];
  const MAX_SCORE = CHECKS.reduce((a, c) => a + c.score, 0);

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // 위험 점수: 점검 항목 중 가장 높은 점수 (1 양호 ~ 5 매우 위험)
  const level = n => n >= 5 ? '긴급 확인 권장' : n == 4 ? '확인 필요' : n == 3 ? '주의' : n > 0 ? '기타' : '미선택';
  const levelShort = n => n >= 5 ? '긴급' : n == 4 ? '확인 필요' : n == 3 ? '주의' : n > 0 ? '경미' : '-';
  const levelClass = n => n >= 5 ? 'lv3' : n == 4 ? 'lv2' : n == 3 ? 'lv1' : 'lv0';
  const levelColor = n => n >= 5 ? '#dc2626' : n == 4 ? '#ea580c' : n == 3 ? '#eab308' : '#16a34a';

  function fmt(v) {
    const d = new Date(v);
    if (isNaN(d)) return '-';
    const p = x => String(x).padStart(2, '0');
    return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  let toastTimer;
  function toast(msg) {
    let t = document.getElementById('toast');
    if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { }
    try {
      const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;opacity:0;top:0'; document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy'); ta.remove(); return ok;
    } catch (e) { return false; }
  }

  // 사진을 JPEG로 축소 (업로드 용량 절약)
  function resizeImage(file, maxSide) {
    return new Promise(resolve => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, maxSide / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(b => resolve(b || file), 'image/jpeg', 0.85);
      };
      img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
      img.src = url;
    });
  }
  const blobToDataURL = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.onerror = () => r(''); f.readAsDataURL(b); });

  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() :
    'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));

  function reportText(r) {
    if (r.draft) return r.draft;
    const list = (r.labels && r.labels.length) ? r.labels.map(l => '- ' + l).join('\n') : '- 선택된 위험요소 없음';
    const hasLoc = r.lat != null && r.lng != null;
    return `${r.facility || '해당 시설'} 인근 공사현장에서 시민이 확인 가능한 위험요소가 발견되었습니다.

확인된 위험요소:
${list}

위험도: ${level(r.score)}
위험 점수: ${r.score}점

위치:
${r.address || '주소 미입력'}
${hasLoc ? `위도: ${Number(r.lat).toFixed(6)}, 경도: ${Number(r.lng).toFixed(6)}` : 'GPS 위치 미입력'}

첨부 사진: ${r.photo_count || 0}장

상세 내용:
${r.memo || '별도 메모 없음'}

어린이, 노인, 장애인 등 취약계층의 이동이 많은 시설 주변으로 판단되어 현장 확인 및 안전조치를 요청드립니다.`;
  }

  window.SC = { FACILITIES, CHECKS, STATES, MAX_SCORE, esc, level, levelShort, levelClass, levelColor, fmt, toast, copyText, resizeImage, blobToDataURL, uuid, reportText };
})();
