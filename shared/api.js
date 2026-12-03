// 세이프체크 데이터 계층
// - Supabase 설정이 있으면 Supabase(DB + Storage + Realtime) 사용
// - 없으면 데모 모드(localStorage) 사용
(function () {
  const CFG = window.SAFECHECK_CONFIG || {};
  const STATES = window.SC.STATES;
  const useSupabase = !!(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY && window.supabase);
  const BUCKET = 'report-photos';

  const clean = r => ({
    id: String(r.id),
    created_at: r.created_at,
    updated_at: r.updated_at || r.created_at,
    facility: String(r.facility || ''),
    address: String(r.address || ''),
    lat: Number.isFinite(Number(r.lat)) && r.lat !== null ? Number(r.lat) : null,
    lng: Number.isFinite(Number(r.lng)) && r.lng !== null ? Number(r.lng) : null,
    loc_source: r.loc_source || null,
    checked: Array.isArray(r.checked) ? r.checked.map(Number) : [],
    labels: Array.isArray(r.labels) ? r.labels.map(String) : [],
    score: Number(r.score) || 0,
    memo: String(r.memo || ''),
    photo_paths: Array.isArray(r.photo_paths) ? r.photo_paths.map(String) : [],
    photo_count: Number(r.photo_count) || 0,
    status: STATES.includes(r.status) ? r.status : '접수',
    status_history: Array.isArray(r.status_history) ? r.status_history : [],
    admin_note: String(r.admin_note || ''),
    // 사용자 앱(AI 점검) 확장 필드
    detail: String(r.detail || ''),
    group_name: String(r.group_name || ''),
    dept: String(r.dept || ''),
    summary: String(r.summary || ''),
    items: Array.isArray(r.items) ? r.items.filter(i => i && typeof i === 'object').map(i => ({ text: String(i.text || ''), score: Math.min(5, Math.max(1, parseInt(i.score) || 1)), reason: String(i.reason || '') })) : [],
    qa: Array.isArray(r.qa) ? r.qa.filter(x => x && typeof x === 'object').map(x => ({ q: String(x.q || ''), a: String(x.a || '') })) : [],
    ai_used: String(r.ai_used || ''),
    draft: String(r.draft || '')
  });

  /* ================= 데모 모드 ================= */
  const DEMO_KEY = 'safecheck-demo-reports';
  const demoRead = () => { try { const v = JSON.parse(localStorage.getItem(DEMO_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } };
  const demoWrite = list => { localStorage.setItem(DEMO_KEY, JSON.stringify(list)); window.dispatchEvent(new Event('sc-demo-change')); };

  const demo = {
    mode: 'demo',
    async submitReport(report, files) {
      const photo_paths = [];
      for (const f of files) {
        const b = await window.SC.resizeImage(f, 900); // 데모는 브라우저 용량이 작아 더 작게
        const d = await window.SC.blobToDataURL(b); if (d) photo_paths.push(d);
      }
      const now = new Date().toISOString();
      const row = { ...report, created_at: now, updated_at: now, photo_paths, status: '접수', status_history: [], admin_note: '' };
      const list = demoRead(); list.push(row);
      try { demoWrite(list); }
      catch (e) { row.photo_paths = []; list[list.length - 1] = row; demoWrite(list); return { id: row.id, photoFail: files.length }; }
      return { id: row.id, photoFail: 0 };
    },
    async myStatuses(ids) {
      const set = new Set(ids);
      return demoRead().filter(r => set.has(r.id)).map(r => ({ id: r.id, status: r.status || '접수', created_at: r.created_at, facility: r.facility, score: r.score }));
    },
    async session() { return { email: '데모 관리자' }; },
    async signIn() { return { email: '데모 관리자' }; },
    async signOut() { },
    async isAdmin() { return true; },
    async listReports() { return demoRead().map(clean); },
    async updateReport(id, patch) {
      const list = demoRead(); const i = list.findIndex(r => r.id === id);
      if (i < 0) throw new Error('not found');
      list[i] = { ...list[i], ...patch, updated_at: new Date().toISOString() }; demoWrite(list);
    },
    async deleteReport(id) { demoWrite(demoRead().filter(r => r.id !== id)); },
    async photoUrls(paths) { return paths; },
    subscribe(cb) {
      const h = () => cb();
      window.addEventListener('storage', e => { if (e.key === DEMO_KEY) h(); });
      window.addEventListener('sc-demo-change', h);
      const t = setInterval(h, 15000);
      return () => { window.removeEventListener('sc-demo-change', h); clearInterval(t); };
    },
    async seedDemo() {
      // 지도 확인용 예시 데이터 (진주시 일대, 실제 신고 아님)
      const base = [
        { f: '어린이집', g: '시설', d: '보육 담당 부서', a: '[예시] 진주시 가좌동 ○○어린이집', dt: '정문 계단 옆', lat: 35.1531, lng: 128.0952,
          m: '정문 계단 난간이 흔들리고 손잡이 고정 볼트가 빠져 있습니다.', it: [['계단·난간 파손 여부 확인', 4, '난간 흔들림과 볼트 탈락이 설명에 있습니다.'], ['균열 여부 확인', 2, '관련 내용이 없습니다.']] },
        { f: '전통시장', g: '시설', d: '시장 관리 담당 부서', a: '[예시] 진주중앙시장', dt: '중앙 통로 아케이드', lat: 35.1922, lng: 128.0846,
          m: '아케이드 철골에 녹이 심하고 비가 오면 지붕에서 물이 샙니다.', it: [['철골 부식·단면손실 여부 확인', 4, '녹이 심하다는 설명이 있습니다.'], ['내부 누수 여부 확인', 3, '누수 설명이 있습니다.']] },
        { f: '옹벽·절토사면', g: '시설', d: '방재·도로 관리 부서', a: '[예시] 진주시 하대동 주택가 옹벽', dt: '골목 끝', lat: 35.1880, lng: 128.1150,
          m: '옹벽이 배부름처럼 튀어나오고 아래로 토사가 흘러내립니다.', it: [['배부름·기울어짐 여부 확인', 5, '배부름과 토사 유출이 함께 보입니다.'], ['토사 유출 여부 확인', 5, '토사가 흘러내린다는 설명이 있습니다.']] },
        { f: '육교·지하보도', g: '시설', d: '도로·시설물 관리 부서', a: '[예시] 진주시 칠암동 육교', dt: '남쪽 계단', lat: 35.1806, lng: 128.0925,
          m: '계단 모서리가 깨져 철근이 보입니다.', it: [['철근 노출 여부 확인', 4, '철근이 보인다는 설명이 있습니다.'], ['바닥·계단 균열 여부 확인', 3, '모서리 파손이 있습니다.']] },
        { f: '가로등 고장', g: '생활', d: '가로등 관리 부서', a: '[예시] 진주시 상대동 ○○로', dt: '버스정류장 앞', lat: null, lng: null,
          m: '가로등이 며칠째 꺼져 있습니다. (GPS 없이 주소만 입력된 예시)', it: [['점등 불량 여부 확인', 3, '꺼져 있다는 설명이 있습니다.']] }
      ];
      const list = demoRead(); const now = Date.now();
      base.forEach((b, i) => {
        const items = b.it.map(x => ({ text: x[0], score: x[1], reason: x[2] }));
        const score = Math.max(...items.map(x => x.score));
        const t = new Date(now - (i + 1) * 3600e3 * 5).toISOString();
        list.push({ id: window.SC.uuid(), created_at: t, updated_at: t, facility: b.f, group_name: b.g, dept: b.d, address: b.a, detail: b.dt,
          lat: b.lat, lng: b.lng, loc_source: b.lat ? 'gps' : null, checked: [], labels: items.map(x => x.text), items, qa: [],
          score, summary: b.f + ' 관련 예시 신고입니다.', memo: b.m, ai_used: '예시', photo_paths: [], photo_count: 0,
          status: i === 3 ? '검토중' : '접수', status_history: i === 3 ? [{ state: '검토중', at: t }] : [], admin_note: '' });
      });
      demoWrite(list);
    },
    async clearDemo() { demoWrite([]); }
  };

  /* ================= Supabase ================= */
  let sb = null;
  if (useSupabase) sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);

  const live = {
    mode: 'supabase',
    async submitReport(report, files) {
      const photo_paths = []; let photoFail = 0;
      for (let i = 0; i < files.length; i++) {
        try {
          const b = await window.SC.resizeImage(files[i], CFG.PHOTO_MAX_SIDE || 1600);
          const path = `${report.id}/${i + 1}.jpg`;
          const { error } = await sb.storage.from(BUCKET).upload(path, b, { contentType: 'image/jpeg', upsert: false });
          if (error) throw error; photo_paths.push(path);
        } catch (e) { photoFail++; }
      }
      // 시민은 조회 권한이 없으므로 insert 후 select 하지 않음 (id는 클라이언트에서 생성)
      const { error } = await sb.from('reports').insert({ ...report, photo_paths });
      if (error) throw error;
      return { id: report.id, photoFail };
    },
    async myStatuses(ids) {
      if (!ids.length) return [];
      const { data, error } = await sb.rpc('report_status', { ids });
      if (error) throw error; return data || [];
    },
    async session() { const { data } = await sb.auth.getSession(); return data.session ? data.session.user : null; },
    async signIn(email, password) {
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error; return data.user;
    },
    async signOut() { await sb.auth.signOut(); },
    async isAdmin() { const { data, error } = await sb.rpc('is_admin'); return !error && data === true; },
    async listReports() {
      const out = []; const page = 1000;
      for (let from = 0; from < 20000; from += page) {
        const { data, error } = await sb.from('reports').select('*').order('created_at', { ascending: false }).range(from, from + page - 1);
        if (error) throw error; out.push(...data); if (data.length < page) break;
      }
      return out.map(clean);
    },
    async updateReport(id, patch) {
      const { error } = await sb.from('reports').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id);
      if (error) throw error;
    },
    async deleteReport(id) {
      const { data } = await sb.from('reports').select('photo_paths').eq('id', id).single();
      if (data && data.photo_paths && data.photo_paths.length) await sb.storage.from(BUCKET).remove(data.photo_paths);
      const { error } = await sb.from('reports').delete().eq('id', id); if (error) throw error;
    },
    async photoUrls(paths) {
      if (!paths.length) return [];
      const { data, error } = await sb.storage.from(BUCKET).createSignedUrls(paths, 3600);
      if (error) return [];
      return data.map(d => d.signedUrl).filter(Boolean);
    },
    subscribe(cb) {
      const ch = sb.channel('reports-admin')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'reports' }, () => cb())
        .subscribe();
      const t = setInterval(cb, 60000); // 실시간 연결이 끊겨도 1분마다 새로고침
      return () => { sb.removeChannel(ch); clearInterval(t); };
    }
  };

  window.SafeAPI = useSupabase ? live : demo;
})();
