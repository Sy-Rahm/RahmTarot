// Coordinates describe card centres. Labels are stored in draw order, even when
// a reading compares columns or alternates between two sides of the field.
const point = (name, x, y) => ({ name, x, y });

function across(index, count) {
  if (count === 1) return .5;
  const span = Math.min(.92, (count - 1) * .32);
  return .5 + (index / (count - 1) - .5) * span;
}

function rows(...bands) {
  return bands.flatMap((band, r) => band.map((name, c) =>
    point(name, across(c, band.length), bands.length === 1 ? .5 : .05 + .90 * r / (bands.length - 1))));
}

function positions(names, xy) {
  return names.map((name, i) => point(name, ...xy[i]));
}

function wheel(names, center) {
  const slots = names.map((name, i) => {
    const angle = -Math.PI / 2 + 2 * Math.PI * i / names.length;
    return point(name, .5 + .46 * Math.cos(angle), .5 + .46 * Math.sin(angle));
  });
  if (center) slots.push(point(center, .5, .5));
  return slots;
}

// One column per subject. Read down a column before moving to the next.
function compare(subjects, roles) {
  return subjects.flatMap((subject, c) => roles.map((role, r) =>
    point(subject + '의 ' + role, across(c, subjects.length), .04 + .92 * r / (roles.length - 1))));
}

// Leave the centre open for the focus when four subjects span three rows.
function focusAndGroups(focus, subjects, roles, label = (subject, role) => subject + '의 ' + role) {
  const groups = subjects.flatMap((subject, c) => roles.map((role, r) => {
    const x = roles.length === 3 && subjects.length === 4 ? [.04, .27, .73, .96][c] : across(c, subjects.length);
    return point(label(subject, role), x, .04 + .92 * r / (roles.length - 1));
  }));
  return [point(focus, .5, .5), ...groups];
}

// Each alternative gets its own row. This keeps even five-position paths legible.
function paths(subjects, roles) {
  return rows(...subjects.map(subject => roles.map(role => subject + '의 ' + role)));
}

function spread(name, slots) { return { name, slots }; }

const circle = ['신월(시작)', '초승(준비)', '상현(행동)', '차오름(조정)', '보름(드러남)', '기울기(나눔)', '하현(정리)', '그믐(쉼)'];
const seasons = ['봄', '여름', '가을', '겨울'];
const fiveScenes = ['첫 번째 일', '두 번째 일', '세 번째 일', '네 번째 일', '다섯 번째 일'];
const monthPairs = Array.from({ length: 6 }, (_, i) => {
  const x = i % 2 === 0 ? .04 : .73;
  const y = .04 + .46 * Math.floor(i / 2);
  return [point((i + 1) + '개월째의 기억', x, y), point((i + 1) + '개월째에 얻은 것', x + .23, y)];
}).flat();

export const individualSpreads = {
  'daily-card': spread('오늘의 카드', rows(['오늘의 주제'])),
  'overlooked-clue': spread('놓친 단서', rows(['놓치고 있는 것'])),
  'my-feeling': spread('내 마음', rows(['가장 큰 감정'])),
  'let-go-today': spread('내려놓을 것', rows(['오늘 놓아도 될 것'])),

  'two-perspectives': spread('두 사람의 입장', rows(['나의 입장', '상대의 입장'])),
  'keep-release': spread('남길 것과 놓을 것', rows(['남길 것', '놓을 것'])),
  'opportunity-cost': spread('기회와 대가', rows(['기회', '감수할 대가'])),
  'fact-interpretation': spread('사실과 내 해석', rows(['눈에 보인 일', '내가 붙인 의미'])),
  'daily-priorities': spread('오늘의 우선순위', rows(['지금 할 일', '기다릴 일'])),

  'situation-action-result': spread('상황, 행동, 결과', rows(['상황', '행동', '결과'])),
  'mind-body-spirit': spread('마음, 몸, 영혼', positions(['마음', '몸', '영혼'], [[.5,.06],[.16,.9],[.84,.9]])),
  'strength-advice': spread('강점과 약점', rows(['강점', '약점'], ['조언'])),
  'my-part': spread('내 몫', rows(['바꿀 수 있는 것', '받아들일 것', '오늘 할 일'])),

  'four-weeks': spread('앞으로 4주', rows(['1주차', '2주차', '3주차', '4주차'])),
  'marseille-cross': spread('마르세유식 십자', positions(['도움', '장애', '취할 방향', '도달점'], [[.08,.5],[.92,.5],[.5,.03],[.5,.97]])),
  'johari-window': spread('조하리의 창', rows(['서로 아는 나', '남만 보는 나'], ['나만 아는 나', '아직 모르는 나'])),
  'before-talking': spread('대화하기 전', rows(['전할 말', '먼저 물을 것'], ['오해할 점', '지킬 선'])),
  'new-start': spread('새 출발', rows(['시작하는 이유', '갖춘 것'], ['부족한 것', '첫 시도'])),

  'five-flow': spread('기본 흐름', rows(['과거', '연결', '현재', '부정', '미래'])),
  pentagram: spread('펜타그램', positions(['행동', '감정', '방향', '생각', '현실 기반'], [[.8,.96],[.96,.39],[.5,.02],[.04,.39],[.2,.96]])),
  'recurring-pattern': spread('반복되는 패턴', rows(['계기', '익숙한 반응'], ['지키는 것', '놓치는 것'], ['다른 선택'])),
  timing: spread('움직일 때', rows(['지금의 흐름'], ['지금 움직이면', '기다리면'], ['준비할 것', '움직일 신호'])),
  'offer-review': spread('제안 한 건', rows(['끌리는 이유', '얻을 것', '대가'], ['확인할 조건', '수락 뒤의 흐름'])),
  'turning-point': spread('전환점', rows(['현재'], ['이대로 갈 때', '바꿀 수 있는 것'], ['바꿀 때의 부담', '바꾼 뒤의 미래'])),
  'relationship-distance': spread('관계의 거리', rows(['지금 거리', '원하는 거리'], ['가까워지는 계기', '부담스러운 지점'], ['다음 태도'])),
  'mixed-feelings': spread('마음의 양면', rows(['기대', '두려움'], ['기대의 이유', '두려움의 이유'], ['더 중요한 마음'])),
  restart: spread('다시 시작하기', rows(['멈춘 이유', '달라진 점', '남은 걸림돌'], ['살릴 경험', '첫 시도'])),
  'month-flow': spread('한 달의 흐름', rows(['이달의 주제'], ['초반', '중반', '후반'], ['살릴 기회'])),
  closure: spread('끝맺음', rows(['끝난 것', '남은 마음'], ['놓을 것', '가져갈 것'], ['다음 시작'])),

  'mini-celtic': spread('미니 켈틱 크로스', positions(['현재', '가로막는 점', '바탕', '최근 과거', '내가 향하는 곳', '가까운 미래'], [[.4,.5],[.6,.5],[.5,.97],[.05,.5],[.5,.03],[.95,.5]])),
  hexagram: spread('헥사그램', positions(['배경', '현재', '전개', '조언', '주변', '내 안의 제약'], [[.5,.03],[.94,.73],[.06,.73],[.5,.97],[.06,.27],[.94,.27]])),
  'deck-interview': spread('덱 인터뷰', rows(['덱의 성격', '강점', '한계'], ['배울 점', '함께 읽는 법', '함께할 때의 흐름'])),
  'then-and-now': spread('그때와 지금', paths(['그때', '지금'], ['바람', '두려움', '선택'])),

  'magic-seven': spread('매직 세븐', positions(['과거', '현재', '가까운 미래', '조언', '주변 상황', '내 쪽의 장애', '예상 결과'], [[.5,.02],[.95,.72],[.05,.72],[.5,.98],[.05,.28],[.95,.28],[.5,.5]])),
  'relationship-seven': spread('릴레이션십', focusAndGroups('지금의 관계', ['나', '상대'], ['겉모습', '속마음', '바라는 점'],
    (who, role) => role === '바라는 점' ? (who === '나' ? '내가' : '상대가') + ' 바라는 점' : who + '의 ' + role)),
  'two-paths-seven': spread('양자택일(대가와 향방)', focusAndGroups('결정 앞의 나', ['A', 'B'], ['선택의 내용', '대가', '향방'])),
  chakras: spread('7차크라', rows(['뿌리(기반)', '천골(즐거움)', '태양신경총(의지)', '가슴(교감)'], ['목(표현)', '미간(통찰)', '정수리(의미)'])),

  'moon-phases': spread('달의 여덟 위상', wheel(circle)),
  'wheel-of-year': spread('계절의 수레바퀴', wheel(['삼하인', '율(동지)', '임볼크', '오스타라(춘분)', '벨테인', '리타(하지)', '루나사', '마본(추분)'])),
  'weekly-opportunities': spread('네 주의 기회와 주의점', compare(['1주', '2주', '3주', '4주'], ['기회', '주의점'])),
  'give-and-receive': spread('관계의 주고받음', compare(['시간', '관심', '도움', '연락'], ['주는 것', '바라는 것'])),

  'nine-box': spread('나인 박스', rows(...['상황', '마음', '선택'].map(subject =>
    ['과거', '현재', '미래'].map(when => when + '의 ' + subject)))),
  mandala: spread('만다라', [point('현재의 나',.5,.5), ...wheel(['추구하는 것', '이상', '이룬 일', '바꿀 습관', '강점', '약점', '나를 보는 시선', '원하는 모습'])]),
  'three-paths': spread('세 갈래 길', paths(['A', 'B', 'C'], ['이점', '대가', '향방'])),
  'life-work-self': spread('일, 관계, 나', paths(['일', '관계', '나'], ['현재', '걸림돌', '다음 행동'])),
  'three-turns': spread('나를 바꾼 세 장면', paths(['첫 장면', '둘째 장면', '셋째 장면'], ['당시의 기대', '내 선택', '남은 영향'])),

  tetractys: spread('테트락티스', rows(['하나의 주제'], ['받아들이는 힘', '움직이는 힘'], ['시작', '이어 가는 힘', '전환'], ['흙(현실)', '물(감정)', '공기(생각)', '불(행동)'])),
  'long-term-paths': spread('두 길의 장기 전망', paths(['A', 'B'], ['이점', '대가', '준비', '첫 변화', '장기 전망'])),
  'relationship-balance': spread('관계의 균형', compare(['신뢰', '대화', '시간', '애정', '경계'], ['현재', '바람'])),
  'unfinished-business': spread('끝내지 못한 일', compare(fiveScenes, ['붙드는 이유', '놓을 조건'])),

  'relationship-cup': spread('관계의 컵', positions(['나의 성향', '상대의 성향', '관계의 바탕', '과거', '현재', '걸림돌과 도움', '내 행동', '상대의 행동', '내 생각', '상대의 생각', '관계의 향방'], [[.05,.08],[.95,.08],[.5,.96],[.32,.96],[.5,.71],[.68,.96],[.20,.36],[.80,.36],[.34,.08],[.66,.08],[.5,.40]])),
  'worry-priorities': spread('고민 우선순위', focusAndGroups('먼저 다룰 것', ['고민 1','고민 2','고민 3','고민 4','고민 5'], ['걱정', '할 수 있는 일'])),
  'people-around-me': spread('내 곁의 사람들', focusAndGroups('질문자', ['관계 1','관계 2','관계 3','관계 4','관계 5'], ['받을 도움', '건넬 말'])),

  'twelve-houses': spread('호로스코프(12하우스)', wheel(['1. 나', '2. 자원', '3. 소통', '4. 가정', '5. 창작', '6. 일상', '7. 동반자', '8. 공유 자원', '9. 탐구', '10. 사회적 역할', '11. 공동체', '12. 내면'])),
  'four-seasons': spread('사계절 리딩', compare(seasons, ['시작', '성장', '마무리'])),
  'four-relationship-stages': spread('관계의 네 시기', compare(['처음', '가까워진 때', '고비', '지금'], ['기대', '행동', '남은 감정'])),
  'life-balance': spread('생활의 균형', compare(['일', '돈', '관계', '휴식'], ['줄일 것', '유지할 것', '늘릴 것'])),

  'four-paths': spread('네 갈래 선택', focusAndGroups('내 선택 기준', ['A', 'B', 'C', 'D'], ['이점', '대가', '향방'])),
  'one-dream': spread('한 가지 꿈', focusAndGroups('내가 꾸는 꿈', ['시작', '성장', '정체', '재도전'], ['도움', '장애', '행동'])),
  'past-half-year': spread('지난 반년 돌아보기', [...monthPairs, point('가져갈 교훈', .5, .5)])
};
