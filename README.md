# 라퓨타 · 생태계 균형의 하늘섬 (서버판)

같은 반 친구 섬끼리 **구름 우편(무작위 선물·방해)**을 주고받고, 교사 화면에서 반 전체 현황을 실시간으로 보는 서버예요.

## Render에 올리기
1. 이 폴더를 GitHub 저장소(예: `seoyuha/laputa`)에 올려요. (`node_modules`, `data.json`은 올리지 않아요)
2. Render → New → Web Service → 저장소 선택
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Plan: Free
3. 주소(`https://laputa-5968.onrender.com`)를 학생에게 알려 줘요. 교사 화면은 같은 주소에서 **교사 관리** 버튼으로 들어가요.

## 알아 둘 점
- 무료 요금제는 한동안 접속이 없으면 잠들어서, 수업 시작 전에 한 번 열어 두면 좋아요(첫 접속 30초~1분).
- 서버 기록(`data.json`)은 무료 요금제에서 서버가 다시 시작되면 지워질 수 있어요. 결과는 교사 화면에서 CSV로 내려받아 두세요.
- 학생 섬(진행 상황)은 각 태블릿에도 저장돼서, 서버가 다시 시작돼도 이어 할 수 있어요.
- `public/index.html` 한 파일만 GitHub Pages에 올리면 구름 우편 없이 혼자 하는 게임으로 동작해요.
