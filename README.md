# Left on README 한국어판

올해 코딩 AI에 가장 많이 보낸 말은 뭘까요? 내 컴퓨터에 남아 있는 대화를 읽고 **사용한 날, 자주 보낸 문구, 가장 바빴던 하루, API 요금으로 환산한 예상 비용**을 한글로 보여줍니다.

[원본 프로젝트](https://github.com/rajsb/left-on-readme) · [설치 및 실행](#설치-및-실행) · [집계 방식](docs/how-it-counts.md) · [MIT 라이선스](LICENSE)

<p align="center">
  <img src="assets/ko-demo-days.jpg" width="32%" alt="예시: 사용한 날 260일과 연간 달력">
  <img src="assets/ko-demo-streak.jpg" width="32%" alt="예시: 31일 연속 사용 기록">
  <img src="assets/ko-demo-cost.jpg" width="32%" alt="예시: API 요금 환산액 303달러 이상">
</p>

위 화면은 원본에 포함된 **가상 데이터**로 만든 예시입니다. 개인 대화나 실제 사용 기록은 포함하지 않았습니다.

## 설치 및 실행

macOS 또는 Linux에서 [Node.js 24 LTS](https://nodejs.org/)와 Git을 설치한 뒤 터미널에서 실행하세요. Windows 네이티브 환경은 아직 지원하지 않습니다.

```sh
git clone https://github.com/info-sum/left-on-readme-ko.git
cd left-on-readme-ko
npm ci --ignore-scripts
npm run build:ko
node dist/start.js --year 2026
```

브라우저에서 연말 결산이 열립니다. 화살표 키나 **다음** 버튼으로 넘겨 보세요. 연도를 바꾸려면 `2026`을 원하는 연도로 바꾸면 됩니다. 실행을 끝내려면 터미널에서 `Ctrl+C`를 누르세요.

다시 볼 때는 저장소 폴더에서 마지막 명령만 실행하면 됩니다. `npx left-on-readme`는 **영문 원본**을 실행합니다. 이 한국어판은 npm에 배포하지 않았습니다.

<details>
<summary>내 기록을 읽지 않고 예시 화면부터 보기</summary>

저장소를 내려받고 `npm ci --ignore-scripts`를 실행한 뒤 아래 명령으로 예시 페이지를 만드세요. Python 3이 필요합니다.

```sh
npm run build
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist-site
```

브라우저에서 [예시 결산](http://127.0.0.1:8000/demo.html#year)을 엽니다. 종료는 `Ctrl+C`입니다.
</details>

## 어떤 기록을 읽나요?

- Claude Code, Codex, OpenCode, Gemini CLI, Copilot CLI, Grok Build의 로컬 기록을 읽습니다. ChatGPT 웹·앱, 클라우드 전용 세션, Cursor는 집계하지 않습니다.
- 기록이 삭제됐거나 다른 컴퓨터에 있다면 일부 기간이 빠질 수 있습니다. Claude Code와 Codex는 입력 기록이 대화보다 오래 남기도 해서 사용일과 비용의 집계 기간이 다를 수 있습니다.
- 비용은 남아 있는 토큰에 API 단가를 적용한 추정치입니다. 구독료나 실제 결제액이 아닙니다. `+`는 단가를 확인할 수 없어 합산하지 못한 토큰이 있다는 뜻입니다.

## 한글로 바뀐 부분

연간 결산을 첫 화면으로 열고, 달력과 날짜, 통계 설명, 대화 유형, 탐색 버튼을 한글로 바꿨습니다. 폴더명과 비공개 반복 문구는 직접 열어 본 뒤에도 다른 장으로 이동하면 다시 가려집니다.

상세 대화 분석, 비용 상세 화면, 터미널 출력과 내보내기 이미지는 영문입니다. 단어 집계는 원본 방식을 사용합니다. 영어의 `please`나 `thanks`를 세는 값으로 한국어 존댓말 사용을 판단할 수는 없습니다.

앞으로 검토할 기능은 한국어 존댓말 분석, 원화 환산, 한글 공유 이미지입니다.

## 개인정보 보호

분석은 내 컴퓨터에서 실행하며 대화 기록을 외부로 전송하지 않습니다. 보고서에 개인 대화나 프로젝트명이 표시될 수 있으니 **로컬 주소나 보고서 HTML은 공유하지 마세요.** 캡처를 올리기 전에도 내용을 확인하세요. [데이터 접근 범위](SECURITY.md)

## 출처와 라이선스

Raj와 원본 기여자들이 만든 [Left on README v1.0.2](https://github.com/rajsb/left-on-readme/tree/ed01b32b2679bf316f6ef78d5f123571c373c9d3)를 바탕으로 [INFOSUM](https://github.com/info-sum)이 관리하는 비공식 한국어 포크입니다. [원본 README](README.upstream.md)에서 영문 사용법을 확인할 수 있습니다.

원본의 [MIT 라이선스](LICENSE)와 [제3자 저작권 고지](THIRD_PARTY.txt)를 유지합니다. 제품명과 로고는 각 소유자에게 속합니다.
