// 세이프체크 공통 설정
// SUPABASE_URL / SUPABASE_ANON_KEY 를 비워두면 "데모 모드"로 동작합니다.
//  - 데모 모드: 데이터가 이 브라우저(localStorage)에만 저장됩니다.
//    같은 주소(도메인)에서 사용자 앱과 관리자 앱을 열면 서로 데이터가 보입니다.
//  - 실제 운영: Supabase 프로젝트의 Project URL 과 anon public key 를 넣으세요.
//    (Supabase 대시보드 → Project Settings → API)
window.SAFECHECK_CONFIG = {
  SUPABASE_URL: '',
  SUPABASE_ANON_KEY: '',

  // 지도 타일 (OpenStreetMap 기본). 트래픽이 많아지면 다른 타일 서비스로 바꾸세요.
  TILE_URL: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  TILE_ATTRIBUTION: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',

  // 위치가 없을 때 지도의 처음 중심 (대한민국 전체)
  DEFAULT_CENTER: [36.35, 127.85],
  DEFAULT_ZOOM: 7,

  // 사진 업로드 전 축소할 최대 변 길이(px)
  PHOTO_MAX_SIDE: 1600,

  // ---- 사용자 앱 AI 설정 (비우면 키워드 기반 기본 규칙으로 동작) ----
  // 주의: 여기 넣은 키는 웹페이지를 여는 누구나 볼 수 있습니다.
  //       공개 저장소에 올릴 때는 사용량 한도를 건 전용 키만 쓰세요.
  HF_TOKEN: '',                          // 허깅페이스 토큰 (Inference Providers 호출 권한만)
  HF_MODEL: 'Qwen/Qwen2.5-7B-Instruct',  // Inference Providers에서 제공되는 모델로 교체 가능
  GEMINI_KEY: '',                        // 선택: 허깅페이스 대안 (사진도 함께 분석)
  GEMINI_MODEL: 'gemini-3.5-flash-lite', // AI Studio에서 현재 사용 가능한 모델명으로 교체
  NAVER_KEY: ''                          // 선택: 네이버 클라우드 지도 Client ID. 비우면 OpenStreetMap
};
