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
    admin_note: String(r.admin_note || '')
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
      // 지도 확인용 예시 데이터 (진주시 가좌동 일대, 실제 신고 아님)
      const base = [
        { f: '어린이집', a: '[예시] 진주시 가좌동 ○○어린이집 정문 앞', lat: 35.1531, lng: 128.0952, c: [3, 6], m: '등원 시간에 공사 차량이 보도를 가로질러 진입합니다.' },
        { f: '전통시장', a: '[예시] 진주중앙시장 인근 상가 리모델링 현장', lat: 35.1922, lng: 128.0846, c: [8, 9], m: '시장 통로 옆에 파이프가 쌓여 있습니다.' },
        { f: '노인복지시설', a: '[예시] 진주시 하대동 ○○경로당 옆 신축 현장', lat: 35.1880, lng: 128.1150, c: [1, 10], m: '' },
        { f: '육교', a: '[예시] 진주시 칠암동 육교 보수공사 구간', lat: 35.1806, lng: 128.0925, c: [4, 5, 7], m: '방진막이 찢어져 바람에 날립니다.' },
        { f: '장애인복지시설', a: '[예시] 진주시 상대동 ○○복지관 맞은편', lat: null, lng: null, c: [2], m: 'GPS 없이 주소만 입력된 예시입니다.' }
      ];
      const list = demoRead(); const now = Date.now();
      base.forEach((b, i) => {
        const checks = window.SC.CHECKS.filter(c => b.c.includes(c.id));
        const t = new Date(now - (i + 1) * 3600e3 * 5).toISOString();
        list.push({ id: window.SC.uuid(), created_at: t, updated_at: t, facility: b.f, address: b.a, lat: b.lat, lng: b.lng, loc_source: b.lat ? 'gps' : null,
          checked: b.c, labels: checks.map(c => c.label), score: checks.reduce((s, c) => s + c.score, 0), memo: b.m, photo_paths: [], photo_count: 0,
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
