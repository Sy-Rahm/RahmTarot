// Published RahmTarot glossary, historical layouts and release records. Keep newest first.
export const glossary = [
  {"name":"방과 리딩","entries":[["리더","Reader","질문에 맞춰 카드와 배열의 의미를 해석하는 사람."],["게스트","Guest","초대 링크로 방에 들어와 질문을 올리고 리딩에 참여하는 사람."],["방과 로비","Room / Lobby","로비에서 방을 만들거나 열어 둔 방을 확인한다. 방에 입장하면 채팅을 할 수 있다."],["리딩","Reading","하나의 질문을 두고 카드를 뽑아 의미를 해석하는 과정."],["리딩 대기","Waiting for a Reading","방에서 첫 리딩이나 다음 리딩이 시작되기를 기다리는 상태."],["질문 접수","Question Received","게스트의 질문이 등록되어 리더에게 표시된 상태."]]},
  {"name":"카드 뽑기와 배치","entries":[["덱","Deck","타로 카드 한 벌."],["셔플","Shuffle","덱에 남은 카드를 섞는 동작."],["필드","Field","리더와 게스트가 카드를 펼쳐 놓고 함께 보는 화면."],["스프레드","Spread","카드를 놓는 위치와 각 자리의 의미를 정한 배열."],["자유 배열","Free Layout","리더가 질문에 맞춰 카드의 위치와 의미를 정하는 배치 방식."],["자리(슬롯)","Position / Slot","스프레드에서 카드 한 장이 놓이는 위치."],["자리 번호","Position Number","스프레드 안에서 각 자리를 구분하는 번호."],["뽑은 순서","Draw Order","덱에서 카드를 한 장씩 고른 순서."],["보조 카드","Clarifier","이미 뽑은 카드의 의미를 더 살펴보기 위해 추가로 뽑는 카드."],["정방향(업라이트)","Upright","리더가 보는 방향에서 카드 그림이 똑바로 놓인 상태."],["역방향(리버스)","Reversed","리더가 보는 방향에서 카드 그림의 위아래가 뒤집혀 놓인 상태."]]},
  {"name":"메모와 해석","entries":[["키워드","Keyword","카드의 의미를 짧은 단어나 구절로 나타낸 것."],["카드 메모","Card Note","리더가 카드의 키워드를 현재 질문에 맞춰 해석한 기록."],["자리 메모","Position Note","‘현재’나 ‘조언’처럼 정해진 자리에 남기는 풀이. 카드를 옮겨도 자리 메모는 그 자리에 남는다."],["상징","Symbol","카드 그림에서 의미를 담고 있는 인물, 사물, 색, 동작 등의 요소."],["카드 조합","Card Combination","서로의 의미를 연결해 읽는 두 장 이상의 카드."],["종합 해석","Overall Interpretation","각 자리의 해석을 모아 질문 전체에 대해 정리한 답."],["대표 카드","Significator","리딩에서 특정 인물이나 질문의 주제를 나타내도록 정한 카드."]]},
  {"name":"카드 분류","entries":[["아르카나","Arcana","타로 카드를 메이저와 마이너로 나눌 때 쓰는 분류 명칭."],["메이저 아르카나(메이저 카드)","Major Arcana","유니버셜 웨이트 덱에서 0번 바보부터 21번 세계까지의 카드 22장."],["마이너 아르카나(마이너 카드)","Minor Arcana","네 수트에 각각 14장씩 속하는 카드 56장."],["수트","Suit","마이너 카드를 그림 속 상징에 따라 나누는 네 가지 분류."],["완드","Wands","지팡이를 상징으로 쓰는 수트."],["컵","Cups","잔을 상징으로 쓰는 수트."],["소드","Swords","검을 상징으로 쓰는 수트."],["펜타클","Pentacles","오각별이 새겨진 원반을 상징으로 쓰는 수트."],["숫자 카드","Number Cards","각 수트에서 에이스부터 10까지에 해당하는 카드."],["에이스","Ace","각 수트에서 숫자 1에 해당하는 카드."],["궁정 카드(코트 카드)","Court Cards","각 수트의 인물 카드 네 장을 가리키는 말. 페이지(Page, 시종), 나이트(Knight, 기사), 퀸(Queen, 여왕), 킹(King, 왕)"]]},
  {"name":"관계 리딩","entries":[["관계 스프레드","Relationship Spread","두 사람 이상의 입장과 서로의 관계를 살펴보는 배열."],["다인 리딩","Group Reading","리더가 이번 질문에 참여할 게스트를 지정하고, 그 게스트들이 같은 필드에서 카드를 뽑는 방식."],["뽑은 사람","Drawn by","덱에서 그 카드를 처음 고른 사람. 다인 리딩에서는 카드에 닉네임과 참여자별 색이 표시된다."]]}
];

export const references = [
  {"count":1,"title":"원 카드(오늘의 카드)","question":"오늘 어떤 태도를 가져가면 좋을까?","note":"카드 한 장을 중앙에 놓는다.","order":"1 오늘 유의할 점","url":"https://learntarot.com/less5.htm"},
  {"count":2,"title":"두 사람 비교","question":"같은 상황을 우리는 어떻게 다르게 보고 있을까?","note":"두 사람의 입장에 한 장씩 배정한다.","order":"1 나의 입장 / 2 상대의 입장","url":"https://startarot.kr/reading"},
  {"count":2,"title":"투 카드 크로스","question":"지금 가장 먼저 풀어야 할 장애물은 무엇일까?","note":"①을 세로로 놓고 ②를 가로로 겹친다.","order":"1 현재 상황 / 2 가로막는 점","url":"https://littleredtarot.com/short-two-card-tarot-spread/"},
  {"count":3,"title":"쓰리 카드(시간과 행동)","question":"이 일이 어떤 과정을 거쳐 지금에 이르렀을까?","note":"왼쪽부터 과거, 현재, 가까운 미래 순으로 읽는다. 상황, 행동, 결과로 해석할 때는 뽑기 전에 세 자리의 의미를 정한다.","order":"1 과거 / 2 현재 / 3 가까운 미래","url":"https://labyrinthos.co/blogs/learn-tarot-with-labyrinthos-academy/3-card-tarot-spreads-simple-tarot-spreads-organized-by-layout"},
  {"count":3,"title":"세 장 관계 배열","question":"우리는 어떤 방식으로 협업하고 있을까?","note":"양 끝에 두 사람의 카드를 한 장씩 놓고, 가운데에 세 번째 카드를 놓는다.","order":"1 나 / 2 상대 / 3 두 사람의 관계","url":"https://labyrinthos.co/blogs/learn-tarot-with-labyrinthos-academy/examining-relationships-with-tarot-3-love-tarot-spreads-to-understand-you-your-partner"},
  {"count":3,"title":"삼각형 세 측면","question":"요즘 내 생활에서 세 측면의 균형은 어떤가?","note":"세 꼭짓점에 카드를 한 장씩 놓고 세 관점을 동등하게 해석한다.","order":"1 정신 / 2 신체 / 3 영혼","url":"https://labyrinthos.co/blogs/learn-tarot-with-labyrinthos-academy/3-card-tarot-spreads-simple-tarot-spreads-organized-by-layout"},
  {"count":4,"title":"4원소","question":"이 계획에서 행동과 자원은 균형을 이루는가?","note":"불, 물, 공기, 흙 순으로 한 줄 또는 사각형으로 놓는다. 람타로는 사각형을 쓴다.","order":"1 불(행동) / 2 물(감정) / 3 공기(생각) / 4 흙(현실 자원)","url":"https://arcanawell.com/spreads/four-elements-spread/"},
  {"count":4,"title":"4주 또는 4분기 흐름","question":"다가올 한 달을 주별로 어떻게 준비할까?","note":"네 자리를 1~4주 또는 1~4분기로 정하고 첫 기간부터 차례로 놓는다.","order":"1 첫 기간 / 2 둘째 기간 / 3 셋째 기간 / 4 넷째 기간","url":"https://startarot.kr/reading"},
  {"count":4,"title":"마르세유식 십자(계산형)","question":"현재 상황과 방해 요인을 함께 보면 어떤 조언이 나올까?","note":"메이저 아르카나 네 장을 뽑는다. 중앙 자리는 이 네 장의 번호로 계산한 종합 카드에 해당한다.","order":"1 상황 / 2 장애물 / 3 조언 / 4 도달점 / Σ 계산한 종합 카드","url":"https://www.quelfuturvoyance.com/tirage-en-croix-tarot/"},
  {"count":5,"title":"다섯 장 기본 십자","question":"내 생각과 마음은 지금의 일에 어떤 영향을 주고 있을까?","note":"가로줄에 과거, 현재, 미래를 놓고 세로줄에 마음과 생각을 놓는다. 람타로의 다섯 장 십자는 도움, 걸림돌, 조언, 전망을 다룬다.","order":"1 현재 / 2 바탕이 되는 마음 / 3 과거 / 4 생각 / 5 미래","url":"https://www.ili.or.kr/upfiledata/Board/%ED%83%80%EB%A1%9C%EB%A7%88%EC%8A%A4%ED%84%B0_%EC%A0%84%EC%A7%80%EC%9D%80_%EA%B5%90%EC%95%88%EB%AA%A8%EC%9D%8C.pdf#page=71"},
  {"count":5,"title":"양자택일 5장","question":"팀 프로젝트에서 두 방향 중 각각 어떤 과정을 거칠까?","note":"중앙에서 시작해 선택 A의 과정과 결과는 오른쪽, 선택 B의 과정과 결과는 왼쪽에 놓는다. 람타로는 첫 카드 오른쪽의 윗줄이 A, 아랫줄이 B다.","order":"1 현재 / 2 A의 과정 / 3 A의 결과 / 4 B의 과정 / 5 B의 결과","url":"https://www.ili.or.kr/upfiledata/Board/%ED%83%80%EB%A1%9C%EB%A7%88%EC%8A%A4%ED%84%B0_%EC%A0%84%EC%A7%80%EC%9D%80_%EA%B5%90%EC%95%88%EB%AA%A8%EC%9D%8C.pdf#page=75"},
  {"count":5,"title":"다섯 장 편자","aliases":"말발굽 말굽 말편자 호스슈 horseshoe","question":"예상과 달라진 점은 무엇일까?","note":"두 번째와 세 번째 카드를 비교한 뒤 가까운 미래와 먼 미래를 차례로 읽는다.","order":"1 현재 / 2 예상한 전개 / 3 뜻밖의 변수 / 4 가까운 미래 / 5 먼 미래","url":"https://savehub.co.kr/spread/horseshoe/"},
  {"count":5,"title":"펜타그램","question":"이 작업에서 내 에너지는 어디에 집중돼 있을까?","note":"오각별 오른쪽 아래부터 반시계 방향으로 놓는다.","order":"1 불(행동) / 2 물(감정) / 3 영(방향) / 4 공기(생각) / 5 흙(기반)","url":"https://stefanscards.wordpress.com/2018/01/20/the-pentagram-tarot-spread/"},
  {"count":6,"title":"피라미드 6장","question":"막힌 일을 다음 단계로 옮기려면 무엇을 할까?","note":"아래부터 3장, 2장, 1장 순으로 놓는다. 꼭대기부터 놓는 변형도 있다.","order":"1 상황 / 2 장애 / 3 도움 / 4 취할 행동 / 5 내려놓을 것 / 6 예상 방향","url":"https://readmyspread.com/learn-tarot/the-pyramid-tarot-spread/"},
  {"count":6,"title":"미니 켈틱 크로스","question":"현재 고민의 흐름을 간단한 십자로 살펴볼까?","note":"중앙에 ①②를 겹쳐 놓고 상하좌우에 한 장씩 놓는다.","order":"1 현재 / 2 영향 또는 장애 / 3 바탕 / 4 최근 과거 / 5 의식적 방향 / 6 가까운 미래","url":"https://savehub.co.kr/spread/mini-celtic-cross/"},
  {"count":6,"title":"헥사그램 6장형","question":"여러 관점에서 이 갈등을 어떻게 볼 수 있을까?","note":"육각별 꼭짓점 여섯 곳에 놓고 중앙은 비워 둔다.","order":"1 배경 / 2 현재 / 3 전개 / 4 조언 / 5 주변 / 6 내 안의 제약","url":"https://startarot.kr/reading"},
  {"count":7,"title":"말발굽(호스슈)","question":"이 고민에 주변과 내가 각각 어떤 영향을 주고 있을까?","note":"이 예시는 왼쪽 위에서 출발해 아래를 거쳐 오른쪽 위로 간다. 람타로는 꼭대기에 ④ 조언을 놓고 ⑥에 장애물을 둔다.","order":"1 과거 / 2 현재 / 3 숨은 영향 / 4 질문자 / 5 주변의 태도 / 6 취할 행동 / 7 가능한 결과","url":"https://www.learnreligions.com/seven-card-horseshoe-tarot-spread-2562801","aliases":"편자 말굽 말편자 horseshoe"},
  {"count":7,"title":"매직 세븐","question":"이 상황에서 내가 조정할 수 있는 것은 무엇일까?","note":"①~③과 ④~⑥이 각각 삼각형을 이룬다. ⑦은 중앙에 놓는다.","order":"1 과거 / 2 현재 / 3 가까운 미래 / 4 조언 / 5 상대 또는 주변 / 6 내 안의 장애 / 7 예상 결과","url":"https://www.ili.or.kr/upfiledata/Board/%ED%83%80%EB%A1%9C%EB%A7%88%EC%8A%A4%ED%84%B0_%EC%A0%84%EC%A7%80%EC%9D%80_%EA%B5%90%EC%95%88%EB%AA%A8%EC%9D%8C.pdf#page=74"},
  {"count":7,"title":"양자택일 7장","question":"두 제안의 이점과 감수할 부담은 어떻게 다를까?","note":"①에서 두 갈래로 나누어 세 장씩 놓는다.","order":"1 결정 앞의 나 / 2 A의 내용 / 3 A의 대가 / 4 A의 향방 / 5 B의 내용 / 6 B의 대가 / 7 B의 향방","url":"https://tarot-tablet.com/spreads/two-paths/"},
  {"count":7,"title":"릴레이션십 7장","question":"서로가 기대하는 협업 방식은 어디에서 엇갈릴까?","note":"②④⑥과 ③⑤⑦을 두 사람의 대응 자리로 비교한다. 상대의 마음을 나타내는 자리는 실제 대화에서 확인할 가설로 해석한다.","order":"1 현재 관계 / 2 내가 보이는 모습 / 3 상대가 보이는 모습 / 4 내 속마음 / 5 상대의 속마음 / 6 내가 바라는 점 / 7 상대가 바라는 점","url":"https://raontarot.tistory.com/entry/%ED%83%80%EB%A1%9C%EC%B9%B4%EB%93%9C-%EB%B0%B0%EC%97%B4%EB%B2%95%EC%8A%A4%ED%94%84%EB%A0%88%EB%93%9C-%EB%A6%B4%EB%A0%88%EC%9D%B4%EC%85%98%EC%89%BD?category=890969"},
  {"count":7,"title":"주간 7일","question":"다가올 일주일에 하루씩 무엇을 챙길까?","note":"시작 요일을 정하고 하루에 한 장씩 놓는다.","order":"1 1일차 / 2 2일차 / 3 3일차 / 4 4일차 / 5 5일차 / 6 6일차 / 7 7일차","url":"https://www.mementoarcana.com/spreads/week-ahead"},
  {"count":7,"title":"7차크라","question":"내 생활을 돌아볼 때 어떤 상징에 마음이 머무는가?","note":"아래에서 위로 읽는 자기 성찰용 상징 배열이다.","order":"1 뿌리(기반) / 2 천골(즐거움) / 3 태양신경총(의지) / 4 가슴(교감) / 5 목(표현) / 6 미간(통찰) / 7 정수리(의미)","url":"https://www.tarot-tablet.com/spreads/chakra/"},
  {"count":8,"title":"달의 위상","question":"한 일을 시작해 마무리할 때까지 어떤 흐름이 필요할까?","note":"① 신월부터 원 둘레에 시계 방향으로 놓는다.","order":"1 신월(시작) / 2 초승(준비) / 3 상현(행동) / 4 차오름(조정) / 5 보름(드러남) / 6 기울기(나눔) / 7 하현(정리) / 8 그믐(쉼)","url":"https://readmyspread.com/learn-tarot/the-moon-phase-tarot-spread/"},
  {"count":9,"title":"나인 박스","question":"생각과 현실의 조건은 시간에 따라 어떻게 달라졌을까?","note":"한 줄에 세 장씩 놓는다. 이 예시에서는 각 열이 차례로 과거, 현재, 미래에 해당한다. 람타로의 세 행은 상황, 마음, 선택이다.","order":"1 과거의 생각 / 2 현재의 생각 / 3 앞으로의 생각 / 4 과거의 상황 / 5 현재의 상황 / 6 앞으로의 상황 / 7 과거의 기반 / 8 현재의 기반 / 9 앞으로의 기반","url":"https://seldomdreams.com/blogs/seldom-dreams/powerful-tarot-spreads"},
  {"count":9,"title":"만다라 9장형","question":"내가 가진 강점과 내가 원하는 모습은 어떻게 이어질까?","note":"①을 중앙에 놓는다. 마름모의 각 줄에는 위에서부터 1장, 2장, 3장, 2장, 1장을 배치한다.","order":"1 나 / 2 추구하는 것 / 3 이상 / 4 이룬 일 / 5 바꿀 습관 / 6 강점 / 7 약점 / 8 자기 인식 / 9 원하는 것","url":"https://s3.amazonaws.com/soulflame.org/upsell/Tarot-Awakening-Mastery.pdf#page=45"},
  {"count":10,"title":"켈틱 크로스","question":"이 고민의 배경부터 주변 요인까지 한 번에 살펴볼까?","note":"여섯 장으로 중앙 십자를 만든 뒤 오른쪽 기둥을 아래부터 채운다. ②를 가로로 겹칠 때의 배치 각도와 카드 자체의 정방향과 역방향은 따로 구분한다.","order":"1 현재 / 2 가로막는 점 / 3 바탕 / 4 과거 / 5 주관적 관점 / 6 가까운 미래 / 7 객관적 관점 / 8 타인의 시선 / 9 두려움과 기대 / 10 문제의 향방","url":"https://www.ili.or.kr/upfiledata/Board/%ED%83%80%EB%A1%9C%EB%A7%88%EC%8A%A4%ED%84%B0_%EC%A0%84%EC%A7%80%EC%9D%80_%EA%B5%90%EC%95%88%EB%AA%A8%EC%9D%8C.pdf#page=73"},
  {"count":10,"title":"생명의 나무","question":"내 의도가 현실의 행동으로 이어지려면 무엇이 필요할까?","note":"왼쪽 기둥은 ③⑤⑧, 중앙은 ①⑥⑨⑩, 오른쪽은 ②④⑦이다. 각 세피라에 붙인 한국어 질문은 도감의 해석 예시이다.","order":"1 케테르(핵심 의도) / 2 호크마(가능성) / 3 비나(구체화) / 4 헤세드(보탬) / 5 게부라(경계) / 6 티페레트(균형) / 7 네차흐(동기) / 8 호드(정리와 표현) / 9 예소드(기반) / 10 말쿠트(현실의 모습)","url":"https://tantor-site-assets.s3.amazonaws.com/bonus-content/P9342_LlewellynsTarot/P9342_LlewellynsTarot_BonusPDF.pdf#page=41"},
  {"count":10,"title":"테트락티스","question":"한 가지 목표를 받치는 힘을 층별로 보면 어떨까?","note":"꼭대기 ①에서 시작해 한 층에 한 장씩 늘려 총 네 층을 만든다.","order":"1 큰 주제 / 2 능동적 힘 / 3 수용하는 힘 / 4 시작 / 5 지속 / 6 결과 / 7 흙(물질) / 8 물(감정) / 9 공기(생각) / 10 불(열정)","url":"https://static1.squarespace.com/static/652f32847ed3cf5df44c04ef/t/67c7eaf309741d60c3fe1d70/1741155062549/Terra%2BLune%2BTarot%2BTetractys%2BSpread%2BGuide.pdf#page=1"},
  {"count":11,"title":"관계의 컵","question":"두 사람의 생각과 실제 행동이 어떻게 다른가?","note":"①② 기질, ⑦⑧ 행동, ⑨⑩ 생각을 한 쌍씩 비교한다. ⑪은 관계의 향방이다.","order":"1 A의 기질 / 2 B의 기질 / 3 관계 기반 / 4 과거 / 5 현재 / 6 장애와 강화 요인 / 7 A의 행동 / 8 B의 행동 / 9 A의 생각 / 10 B의 생각 / 11 관계의 향방","url":"https://savehub.co.kr/spread/cup-of-relationship/"},
  {"count":12,"title":"12개월 연간 운세","question":"한 해를 달별로 돌아보면 무엇에 집중할까?","note":"1월을 맨 위에 둔다. 생일이 있는 달이나 상담한 달을 기준으로 열두 달을 셀 수도 있다.","order":"1 1월 / 2 2월 / 3 3월 / 4 4월 / 5 5월 / 6 6월 / 7 7월 / 8 8월 / 9 9월 / 10 10월 / 11 11월 / 12 12월","url":"https://theluminatarot.com/tarot/guides/year-ahead-tarot-spread-planner/","aliases":"월별"},
  {"count":12,"title":"호로스코프(12하우스)","question":"지금 내 생활의 어느 영역을 돌보면 좋을까?","note":"①을 왼쪽에 놓고 반시계 방향으로 배치한다. 각 자리는 삶의 한 영역에 해당한다.","order":"1 나 / 2 자원 / 3 소통 / 4 가정 / 5 창작과 즐거움 / 6 일상 / 7 파트너십 / 8 공동 자원과 변화 / 9 탐구 / 10 직업 / 11 공동체 / 12 내면","url":"https://orae.tw/en/spreads/twelve-houses"},
  {"count":13,"title":"13장 연간 운세(총운 마지막)","question":"올해의 공통 주제와 달마다 살필 점은 무엇일까?","note":"①~⑫를 원 둘레에 월별로 놓고 ⑬을 중앙에 놓는다. 보조 카드는 해당 월 카드 옆에 놓는다. 다른 달의 자리 번호는 유지된다.","order":"1 1월 / 2 2월 / 3 3월 / 4 4월 / 5 5월 / 6 6월 / 7 7월 / 8 8월 / 9 9월 / 10 10월 / 11 11월 / 12 12월 / 13 중앙(연간 주제)","url":"https://chaibunny.com/blogs/news/how-to-13-card-new-year-ahead-tarot-spread","aliases":"신년운세 월별 12개월"},
  {"count":13,"title":"13장 연간 운세(총운 먼저)","question":"중앙의 주제를 먼저 정하고 앞으로 열두 달을 살펴볼까?","note":"①은 중앙의 총운, ②~⑬은 월별 카드이다. 이번 달을 첫 달로 정할 수도 있다.","order":"1 중앙(연간 주제) / 2 1번째 달 / 3 2번째 달 / 4 3번째 달 / 5 4번째 달 / 6 5번째 달 / 7 6번째 달 / 8 7번째 달 / 9 8번째 달 / 10 9번째 달 / 11 10번째 달 / 12 11번째 달 / 13 12번째 달","url":"https://reflectatarot.com/tarot-spreads/year-ahead"},
  {"count":15,"title":"토트 15장 배열","question":"지금의 경로와 다른 선택이 가져올 가능성은 무엇일까?","note":"토트 덱 설명서에 수록된 배열이다. 중앙과 네 모서리에 각각 세 장을 놓고 각 묶음 안의 관계를 읽는다. 도감에 사용한 78장의 그림은 라이더–웨이트–스미스 원화이다.","order":"1 현재 문제 / 2 현재의 성격 / 3 현재의 조건 / 4 오른쪽 위(가능성) / 5 왼쪽 위(가능성) / 6 왼쪽 아래(심리적 토대) / 7 오른쪽 아래(외부 영향) / 8 오른쪽 위(가능성) / 9 왼쪽 위(가능성) / 10 왼쪽 아래(심리적 토대) / 11 오른쪽 아래(외부 영향) / 12 오른쪽 위(가능성) / 13 왼쪽 위(가능성) / 14 왼쪽 아래(심리적 토대) / 15 오른쪽 아래(외부 영향)","url":"https://www.usgamesinc.com/files/attachments/982/CRBN80_Booklet.pdf#page=6"},
  {"count":21,"title":"로마니 21장","question":"긴 시간에 걸쳐 변해 온 흐름을 어떻게 볼까?","note":"한 줄에 일곱 장씩 놓는다. 이 예시에서 윗줄은 과거, 가운데 줄은 현재, 아랫줄은 미래에 해당한다.","order":"1 과거 1번째 카드 / 2 과거 2번째 카드 / 3 과거 3번째 카드 / 4 과거 4번째 카드 / 5 과거 5번째 카드 / 6 과거 6번째 카드 / 7 과거 7번째 카드 / 8 현재 1번째 카드 / 9 현재 2번째 카드 / 10 현재 3번째 카드 / 11 현재 4번째 카드 / 12 현재 5번째 카드 / 13 현재 6번째 카드 / 14 현재 7번째 카드 / 15 미래 1번째 카드 / 16 미래 2번째 카드 / 17 미래 3번째 카드 / 18 미래 4번째 카드 / 19 미래 5번째 카드 / 20 미래 6번째 카드 / 21 미래 7번째 카드","url":"https://www.learnreligions.com/romany-spread-tarot-cards-4588969"}
];

export const currentRelease = {
  "version": "2.2.0",
  "date": "2026-12-22",
  "title": "채팅 통합 및 전송 속도 개선",
  "sections": {
    "변경 사항": [
      "대기실과 리딩 채팅 통합",
      "질문 종료 후에도 방을 닫기 전까지 대화 유지",
      "비공개 채팅은 메시지를 보낼 당시의 참여자만 열람 가능"
    ],
    "수정 사항": [
      "전송한 메시지가 늦게 표시되는 현상 수정",
      "메시지를 연달아 보낼 때 전송이 멈추는 현상 수정"
    ]
  }
};

export const previousRelease = {
  "version": "2.1.0",
  "date": "2026-12-22",
  "title": "자유 배열 및 스프레드 저장",
  "sections": {
    "추가 사항": [
      "내 배열에 스프레드 저장, 수정, 삭제 및 즐겨찾기 추가"
    ],
    "수정 사항": [
      "스프레드 목록 상단에 자유 배열 고정",
      "자유 배열로 전환 시 카드 위치 유지"
    ]
  }
};

const roomRelease = {
  "version": "2.0.4",
  "date": "2026-12-22",
  "title": "방 관리 및 리딩 필드 개선",
  "sections": {
    "추가 사항": [
      "방 관리에서 게스트 정원 변경 가능",
      "대기실 채팅에 게스트 입장, 퇴장, 재접속 표시",
      "게스트의 메모 탭에 읽지 않은 메모 수 표시"
    ],
    "수정 사항": [
      "화면 크기에 따라 리딩 필드와 카드 간격 조정",
      "보조 카드가 다른 카드를 가리는 현상 수정"
    ]
  }
};

const returnRelease = {
  "version": "2.0.3",
  "date": "2026-12-22",
  "title": "카드 반환 및 메모 저장 오류 수정",
  "sections": {
    "수정 사항": [
      "리더가 메모를 작성하는 중에 게스트가 해당 카드를 덱에 넣으면 방이 종료되는 현상 수정",
      "카드 반환 직전까지 입력한 내용이 이전 메모 TXT에서 누락되는 현상 수정",
      "메모 저장 직후 게스트가 한 장 뽑기를 두 번 눌러야 하는 현상 수정"
    ]
  }
};

const displayRelease = {
  "version": "2.0.2",
  "date": "2026-12-22",
  "title": "화면 및 안내 문구 수정",
  "sections": {
    "수정 사항": [
      "필드 잠금 안내 중복 제거",
      "자리 메모 표시를 점에서 밑줄로 변경",
      "모바일에서 메모창 하단 안내가 화면을 벗어나는 현상 수정",
      "리딩 상태 및 저장 안내, 매크로 예시 수정",
      "사용 설명서에 질문자 퇴장 시 저장 방법과 이전 메모 TXT 안내 추가"
    ]
  }
};

const reconnectRelease = {
  "version": "2.0.1",
  "date": "2026-12-22",
  "title": "오류 수정",
  "sections": {
    "수정 사항": [
      "게스트 재접속 및 정원 처리 오류 수정",
      "다인 리딩 시 자리 이름이 겹치는 현상 수정",
      "태블릿에서 카드 정보가 잘리는 현상 수정"
    ]
  }
};

const webRelease = {
  "version": "2.0.0",
  "date": "2026-12-22",
  "title": "웹 리딩과 스프레드 선택",
  "sections": {
    "방 만들기와 초대": [
      "설치 없이 웹에서 방을 열 수 있어요. 방을 만든 사람이 리더예요.",
      "방 관리에서 게스트 초대를 누르고 링크를 보내세요. 게스트는 링크로 바로 들어올 수 있어요.",
      "혼자 볼 때는 중계 서버에 연결하지 않아요. 게스트와 함께 볼 때는 리더 탭을 열어 두세요. 탭을 닫거나 새로고침하면 방이 끝나요."
    ],
    "스프레드 선택": [
      "카드 장수와 분류를 함께 고르거나 배열명, 자리명, 인원으로 검색할 수 있어요.",
      "목록에서 배열을 눌러 카드 위치와 자리별 뜻을 확인하세요. 적용을 누를 때 필드가 바뀌어요.",
      "읽는 방식을 고르고 별을 누르면 그 방식까지 즐겨찾기에 저장돼요. 최근에 쓴 배열은 최근 탭에서 확인하세요."
    ],
    "메이저 전용 스프레드": [
      "스프레드 선택에서 메이저를 누르면 인연의 흐름(3장), 전환점(5장), 여덟 장의 원(8장)이 나와요.",
      "추가 카드와 보조 카드도 메이저 22장에서 뽑아요. 필드에 마이너가 있으면 덱으로 돌려놓기 전에 확인해요."
    ],
    "스프레드 도감": [
      "기본 20종, 전문 11종, 활용 예시 3종, 메이저 전용 3종으로 총 37종이에요. 읽는 방식은 55가지예요.",
      "7장으로 검색할 때 빠지던 매직 세븐과 주간 7일도 목록에 표시돼요."
    ]
  }
};

export const releases = [currentRelease, previousRelease, roomRelease, returnRelease, displayRelease, reconnectRelease, webRelease];
