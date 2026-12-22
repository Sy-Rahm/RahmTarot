# 람타로 2.0.0

[람타로 열기](https://sy-rahm.github.io/RahmTarot/) · [스프레드 도감](https://sy-rahm.github.io/RahmTarot/guide.html#spreads) · [이용 안내](https://sy-rahm.github.io/RahmTarot/guide.html#start) · [패치노트](https://sy-rahm.github.io/RahmTarot/guide.html#patches)

리더와 게스트가 같은 필드에서 타로 카드를 뽑고, 옮기고, 해석을 나눈다. PC와 휴대폰에서 설치나 회원가입 없이 바로 시작한다.

## 방 만들기와 초대

1. **방 만들기**에서 닉네임과 방 이름을 입력한다. 방을 만든 사람이 리더다.
2. 혼자 볼 때는 **리더 먼저 펼치기**를 누른다. 함께 볼 때는 **방 관리 → 게스트 초대 → 링크 복사**로 초대한다.
3. 게스트는 30분 안에 링크를 열고 닉네임을 입력한다. 비밀방이면 비밀번호 네 자리도 입력한다.
4. 게스트가 질문을 올리면 리더가 대기 명단에서 질문을 고른다. 질문자도 직접 카드를 뽑고 옮길 수 있다.

리더가 탭을 닫거나 새로고침하면 방이 끝난다. 필요한 카드 배치와 메모는 먼저 **PNG · TXT 저장**으로 내려받는다.

## 스프레드

37종을 55가지 방식으로 읽을 수 있다. 장수와 분류를 함께 고르고, 배치와 자리 이름을 확인한 뒤 **적용**을 누른다.

**스프레드 선택 → 메이저**에서 고른 배열은 추가 카드와 보조 카드도 메이저 아르카나 22장 안에서 뽑는다.

| 배열 | 장수 | 읽는 순서 |
| --- | ---: | --- |
| 인연의 흐름 | 3 | 처음 끌린 이유부터 지금의 관계, 앞으로의 방향까지 V자로 읽는다. |
| 전환점 | 5 | 머물 이유와 대가, 바뀔 계기, 가져갈 것, 첫걸음을 짚는다. |
| 여덟 장의 원 | 8 | 중앙의 나를 먼저 보고 왼쪽 위부터 바깥 일곱 장을 반시계로 읽는다. |

일반 배열로 돌아가면 마이너도 다시 뽑을 수 있다. 마르세유식 십자는 처음 네 자리만 메이저로 뽑는다. 여사제의 비밀은 9번을 전체 덱에서 뽑고 메이저일 때만 해석한다.

인연의 흐름과 여덟 장의 원은 [Astrological Ways](https://astrologicalways.com/2022/07/29/3love-tarot-card-spreads/)와 [Charles San의 배열을 소개한 Mary K. Greer의 글](https://marykgreer.com/2009/08/14/circle-of-eight-spread-from-charles-san/)을 참고해 구성했다. 전환점은 람타로에서 만들었다.

## 개발

Node.js 24와 npm을 기준으로 검증했다. 저장소 루트에서 실행한다.

```sh
npm ci
npm test
npm start
```

[로컬 로비](http://127.0.0.1:4173/RahmTarot/)에서 혼자 리딩할 수 있다. 실제 중계는 공식 사이트에서 사용한다. 개발 중 게스트 입장을 확인하려면 아래 브라우저 검사를 실행한다.

- `npm run build`로 정적 사이트 전체를 `dist/`에 만든다. `npm test`와 `npm start`도 먼저 빌드한다.
- `npm run test:browser`는 Python 3, Playwright, Chromium이 필요하다. `CHROME` 환경 변수로 브라우저 경로를 지정할 수 있다. 테스트는 로컬 중계와 임시 방을 사용한다.
- `npm run demo`로 메이저 전용 3종만 골라 볼 수 있는 단일 HTML을 만든다.
- 배열을 수정하면 `node scripts/handbook.mjs --write`로 도감 데이터를 갱신하고 다시 검사한다.

## 파일과 배포

- `pages/`에 로비, 리더, 게스트, 도감, 안내 화면이 있다.
- `src/engine/`은 카드와 스프레드 규칙을, `src/room/`은 방과 권한을 처리한다. 공통 테이블은 `src/client.js`에 있다. 게스트 화면은 `src/guest/`의 입장 처리와 도구를 쓴다.
- `public/`은 카드 원화, 글꼴, 그림과 공통 스타일이다. `src/relay/`는 브라우저의 중계 통신을 담당한다.
- `relay/`는 접속과 사용량을 관리하는 중계 코드다. `test/`의 로컬 중계 검사는 실행할 때 임시 키를 만든다. 서비스 운영 키와 계정 설정은 저장소에 두지 않는다.

`main`이 웹 소스다. `gh-pages`에는 검사한 `dist/` 전체를 반영한다. 이전 초대 주소에는 새 링크를 받는 방법을 안내한다. 운영 중인 중계 서버는 웹 배포와 별개로 관리한다.

[이용 조건](LICENSE) · [카드 출처](public/cards/LICENSE.txt) · [Pretendard 이용 조건](public/fonts/Pretendard-LICENSE.txt)
