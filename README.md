# 세이프체크 — 사용자 앱 · 관리자 앱

취약시설 주변 건설현장 위험요소를 시민이 신고하고(사용자 앱), 관리자가 지도에서 위치를 보며 처리하는(관리자 앱) 웹앱입니다.

```
safecheck-apps/
├─ user/        사용자(시민) 앱   → https://내도메인/user/
├─ admin/       관리자 앱         → https://내도메인/admin/
├─ shared/      두 앱 공용 (설정·데이터 연결·지도 라이브러리)
│   └─ config.js   ← Supabase 주소/키를 여기에 넣습니다
├─ supabase.sql Supabase 데이터베이스 설정 스크립트
└─ index.html   루트 접속 시 사용자 앱으로 이동
```

## 1. 바로 실행해 보기 (데모 모드)

`shared/config.js`가 비어 있으면 **데모 모드**로 돌아갑니다. 데이터는 그 브라우저에만 저장됩니다.

```bash
cd safecheck-apps
python3 -m http.server 8000
```

- 사용자 앱: http://localhost:8000/user/
- 관리자 앱: http://localhost:8000/admin/ → 상단 **예시 신고 넣기**를 누르면 진주시 일대 예시 5건이 지도에 표시됩니다.

> 파일을 더블클릭(file://)으로 열면 지도와 위치 기능이 제대로 동작하지 않을 수 있으니 위처럼 로컬 서버로 여세요.
> 휴대폰 GPS는 **https** 주소에서만 동작합니다 (localhost 제외).

## 2. 실제 운영 (Supabase 연결)

사용자 휴대폰의 신고가 관리자 PC로 넘어가려면 서버 저장소가 필요합니다. Supabase 무료 플랜으로 충분합니다.

1. https://supabase.com 에서 새 프로젝트를 만듭니다.
2. **SQL Editor**에 `supabase.sql` 전체를 붙여넣고 **Run**.
3. **Authentication → Users → Add user**로 관리자 계정(이메일/비밀번호)을 만듭니다.
4. SQL Editor에서 관리자 등록:
   ```sql
   insert into public.admins (user_id)
     select id from auth.users where email = '관리자이메일@example.com'
   on conflict do nothing;
   ```
5. **Authentication → Sign In / Providers**에서 *Allow new users to sign up* 을 꺼 두면 더 안전합니다. (관리자 목록에 없는 계정은 어차피 신고를 볼 수 없습니다.)
6. **Project Settings → API**의 `Project URL`과 `anon public` 키를 `shared/config.js`에 넣습니다.

### 보안 구조
- 시민(로그인 없음): 신고 **작성**과 사진 **업로드**만 가능. 다른 사람 신고는 볼 수 없음.
- 시민의 ‘내 신고 현황’: 자기 기기에 저장된 신고 번호로 **처리 상태만** 조회 (주소·사진·관리자 메모는 안 보임).
- 관리자(`admins` 테이블에 등록된 계정): 전체 조회, 상태 변경, 위치 수정, 메모, 삭제, 사진 열람.
- 사진 저장소는 비공개이며, 관리자 화면에서 1시간짜리 임시 링크로만 열립니다.

## 3. 배포

정적 파일이라 어디든 올리면 됩니다. 폴더 구조를 그대로 유지하세요.

- **Netlify**: app.netlify.com → *Add new site → Deploy manually* → `safecheck-apps` 폴더를 끌어다 놓기
- **GitHub Pages**: 저장소에 올리고 Settings → Pages
- **Vercel / Cloudflare Pages**: 빌드 명령 없이 정적 사이트로 배포

배포 후 사용자 앱 주소(`/user/`)를 QR코드로 만들어 배포하고, 관리자 앱 주소(`/admin/`)는 관리자에게만 공유하세요.
휴대폰에서 사용자 앱을 연 뒤 **홈 화면에 추가**하면 앱처럼 쓸 수 있습니다.

## 3-1. AI 설정 (사용자 앱)

사용자 앱은 사진 → 위치·지도 → 유형 선택·AI 질문 → AI 체크리스트(1~5점) → 결과·접수 순서로 진행됩니다.
`shared/config.js`의 `HF_TOKEN`(허깅페이스) 또는 `GEMINI_KEY`(Google AI Studio)를 넣으면 AI가 질문과 점수를 만들고,
비워 두면 입력 문장의 키워드로 점수를 매기는 기본 규칙으로 동작합니다.
※ 이 키는 웹페이지를 여는 누구나 볼 수 있으니, 사용량 한도를 건 전용 키만 쓰세요.

관리자 앱의 위험도는 사용자 앱과 같은 기준(점검 항목 중 최고 점수)입니다: 5점 긴급 · 4점 확인 필요 · 3점 주의 · 1~2점 경미.

## 4. 지도

- 지도는 Leaflet + OpenStreetMap 타일을 씁니다. 별도 키가 필요 없습니다.
- OpenStreetMap 공용 타일은 소규모 사용만 허용합니다. 이용자가 많아지면 `shared/config.js`의 `TILE_URL`을 유료/자체 타일 서비스로 바꾸세요.
- 주소 ↔ 좌표 변환(‘위치로 주소 채우기’, ‘주소로 위치 찾기’)은 OpenStreetMap Nominatim을 쓰며, 한국 상세 주소는 정확도가 낮을 수 있습니다. 결과는 항상 지도에서 확인 후 저장하세요.
- 관리자 상세 화면의 **카카오맵 / 네이버지도** 링크로 같은 좌표를 국내 지도에서 바로 열 수 있습니다.

## 5. 관리자 앱 기능

- 신고 위치를 위험도 색(빨강 긴급 / 주황 확인 필요 / 노랑 주의 / 초록 경미)으로 지도에 표시, 완료·반려 건은 흐리게
- 상세 화면에 AI 체크리스트(항목별 점수·근거), AI 질문과 시민 답변, 이관 부서 표시
- 마커 클릭 → 요약 팝업 → 상세 보기
- 상태 현황(전체·신규·처리 중·완료·미처리 긴급), 검색·필터·정렬
- 처리 상태 변경(접수 → 검토중 → 조치요청 → 완료 / 반려)과 변경 이력
- 위치 없는 신고: 지도에서 직접 위치 지정 또는 주소로 위치 찾기
- 현장 사진, 관리자 메모, 신고 문구 복사, CSV 내보내기(엑셀에서 열림), 신고 삭제
- 새 신고가 들어오면 자동으로 목록·지도 갱신(Supabase Realtime)
