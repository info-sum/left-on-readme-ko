# Left on README 한국어판

올해 코딩 AI에 가장 많이 보낸 말은 뭘까요? 내 컴퓨터에 남아 있는 대화를 읽고 **사용한 날, 자주 보낸 문구, 가장 바빴던 하루, API 요금으로 환산한 예상 비용**을 한글로 보여줍니다.

## 한 줄로 바로 실행

macOS와 Linux에서 [Node.js 24 LTS](https://nodejs.org/)와 Git이 설치돼 있다면 터미널에 아래 한 줄을 붙여 넣으세요. 저장소를 직접 복제하거나 빌드할 필요가 없습니다.

```sh
npx -y --allow-git=root info-sum/left-on-readme-ko
```

첫 실행 시 GitHub에서 한국어판을 내려받고 내 컴퓨터에 저장된 코딩 AI 기록을 읽습니다. 브라우저에서 올해 결산이 열리면 화살표 키나 **다음** 버튼으로 넘겨 보세요. 종료는 터미널에서 `Ctrl+C`입니다.

[계속 사용할 때 설치 방법](#설치-및-실행) · [원본 프로젝트](https://github.com/rajsb/left-on-readme) · [집계 방식](docs/how-it-counts.md) · [MIT 라이선스](LICENSE)

<p align="center">
  <img src="assets/ko-demo-days.jpg" width="32%" alt="예시: 사용한 날 260일과 연간 달력">
  <img src="assets/ko-demo-streak.jpg" width="32%" alt="예시: 31일 연속 사용 기록">
  <img src="assets/ko-demo-cost.jpg" width="32%" alt="예시: API 요금 환산액 303달러 이상">
</p>

위 화면은 원본에 포함된 **가상 데이터**로 만든 예시입니다. 개인 대화나 실제 사용 기록은 포함하지 않았습니다.

## 설치 및 실행

자주 쓴다면 아래 명령으로 한 번만 설치하세요. 이미 설치했다면 같은 명령으로 업데이트할 수 있습니다.

```sh
npm install -g --allow-git=root info-sum/left-on-readme-ko
```

설치 후에는 원하는 폴더에서 실행하세요.

```sh
left-on-readme-ko
```

- 특정 연도 결산: `left-on-readme-ko --year 2026`
- 브라우저를 열지 않고 통계만 출력: `left-on-readme-ko --json`
- 제거: `npm uninstall -g left-on-readme-ko`

한국어판은 npm 레지스트리가 아닌 이 GitHub 저장소에서 받습니다. `--allow-git=root`는 해당 명령에서 직접 지정한 Git 패키지를 허용하는 npm 옵션입니다. 전역 설정을 바꾸거나 관리자 권한을 요청하지 않습니다. npm 11에서는 `npx -y info-sum/left-on-readme-ko`도 됩니다. `npx left-on-readme`는 영문 원본입니다. Windows 네이티브 환경은 지원하지 않습니다.

<details>
<summary>Git이 없거나 Git으로 설치할 수 없는 경우</summary>

아래 명령은 GitHub에서 소스 압축본을 직접 받아 포함된 실행 파일을 설치합니다. 설치 후 `left-on-readme-ko`를 실행하세요.

```sh
npm install -g --allow-remote=root https://codeload.github.com/info-sum/left-on-readme-ko/tar.gz/refs/heads/main
```
</details>

<details>
<summary>소스에서 직접 빌드하기</summary>

```sh
git clone https://github.com/info-sum/left-on-readme-ko.git
cd left-on-readme-ko
npm ci --ignore-scripts
npm run build:ko
node dist/start.js --year 2026
```

실행용 파일은 `dist/`에 들어 있습니다. 소스를 수정했다면 `npm run build:ko`로 다시 빌드하고 `npm run check`로 검사하세요.
</details>

<details>
<summary>내 기록을 읽지 않고 예시 화면부터 보기</summary>

저장소를 내려받고 `npm ci --ignore-scripts`를 실행한 뒤 아래 명령으로 예시 페이지를 만드세요. Python 3이 필요합니다.

```sh
npm run build:site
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
