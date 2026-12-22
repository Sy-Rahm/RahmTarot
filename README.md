# 람타로 (RahmTarot)

[사이트 바로가기](https://sy-rahm.github.io/RahmTarot/) | [이용 안내](https://sy-rahm.github.io/RahmTarot/guide.html#start) | [패치노트](https://sy-rahm.github.io/RahmTarot/guide.html#patches)

## 개요

람타로는 온라인 타로 리딩을 위한 웹 애플리케이션으로, 리더와 질문자가 하나의 덱을 공유하며 각자의 기기에서 직접 카드를 뽑고 배치한다.

개인 리딩 및 다인 리딩을 지원하며 별도의 프로그램 설치나 회원가입 없이 이용 가능하다.

- 지원 환경 | PC, 모바일
- 참여 인원 | 리더 1인, 게스트 최대 8인
- 사용 덱 | [라이더 웨이트 스미스](https://sy-rahm.github.io/RahmTarot/atlas.html) 78장
- 스프레드 | [37종](https://sy-rahm.github.io/RahmTarot/guide.html#spreads), 55가지 리딩 방식
- 부가 기능 | 실시간 채팅, 메모, 채팅 매크로
- 결과 저장 | 카드 배치(PNG), 질문 및 메모(TXT)

![상호 궁합 7장 배열을 적용한 리더의 PC 화면과 게스트의 모바일 화면](docs/images/RahmTarot-Reading.png)

*상호 궁합(7장) 리딩 예시. 두 참여자가 번갈아 뽑은 카드를 테두리 색상으로 구분한다.*

## 개발 환경

| 구분 | 사용 기술 |
| --- | --- |
| 프론트엔드 | HTML, CSS, JavaScript |
| 실시간 통신 | WebSocket |
| 중계 서버 | Cloudflare Workers, Durable Objects |
| 빌드 | Node.js, esbuild |
| 배포 | GitHub Pages |

## 시스템 구조

리더의 브라우저에서 덱과 카드 배치, 참여자별 조작 권한을 관리한다. 게스트가 초대 링크로 입장하면 중계 서버를 통해 각 참여자의 화면에 카드 배치가 실시간으로 반영된다.

개인 리딩 시에는 중계 서버에 연결하지 않는다.

> 리더가 리딩 탭을 닫거나 새로고침하면 방이 종료된다. 카드 배치와 메모는 방을 종료하기 전에 저장해야 한다.

## 로컬 실행

Node.js 24 이상 및 npm 필요

```bash
git clone https://github.com/Sy-Rahm/RahmTarot.git
cd RahmTarot
npm ci
npm start
```

접속 주소 | [http://127.0.0.1:4173/RahmTarot/](http://127.0.0.1:4173/RahmTarot/)

로컬 환경에서는 개인 리딩이 가능하며, 게스트와 함께 리딩을 진행할 경우 [공식 사이트](https://sy-rahm.github.io/RahmTarot/)에서 방을 개설한다.

### 빌드 및 테스트

```bash
npm run build
npm test
```

## 저작권 및 출처

- [람타로 이용 조건](https://github.com/Sy-Rahm/RahmTarot/blob/main/LICENSE)
- [카드 원화 및 출처](https://github.com/Sy-Rahm/RahmTarot/blob/main/public/cards/LICENSE.txt) | Pamela Colman Smith, 1909
- [Pretendard](https://github.com/Sy-Rahm/RahmTarot/blob/main/public/fonts/Pretendard-LICENSE.txt) | SIL Open Font License 1.1
- 스프레드 참고 자료 | [인연의 흐름](https://astrologicalways.com/2022/07/29/3love-tarot-card-spreads/), [여덟 장의 원](https://marykgreer.com/2009/08/14/circle-of-eight-spread-from-charles-san/)
