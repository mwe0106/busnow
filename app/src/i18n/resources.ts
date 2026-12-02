/**
 * UI strings for ko / en / ja / zh. Stop and route names come from the API in Korean and are not
 * translated. `ko` is the reference: other languages must have exactly the same keys (tested).
 */
const ko = {
  search: {
    title: '노선 검색',
    placeholder: '버스 번호 (예: 472)',
    hint: '버스 번호를 입력하세요',
    empty: '"{{query}}" 노선을 찾지 못했어요',
    interval: '배차 {{min}}분',
    hours: '첫차 {{first}} · 막차 {{last}}',
  },
  routeType: {
    trunk: '간선',
    branch: '지선',
    circular: '순환',
    express: '광역',
    village: '마을',
    airport: '공항',
    incheon: '인천',
    gyeonggi: '경기',
    other: '기타',
  },
  route: {
    title: '노선 상세',
    comingSoon: '정류장 목록과 실시간 위치는 곧 추가됩니다',
  },
  error: {
    NETWORK: '네트워크에 연결할 수 없어요',
    TIMEOUT: '서버 응답이 늦어요. 서버를 깨우는 중일 수 있어요',
    NOT_FOUND: '찾을 수 없어요',
    UPSTREAM_AUTH: '버스 정보 서비스 인증에 문제가 있어요',
    UPSTREAM_QUOTA: '오늘 버스 정보 조회 한도를 넘었어요',
    UPSTREAM_UNAVAILABLE: '버스 정보 서비스가 응답하지 않아요',
    REPLAY_MISS: '데모 데이터에 없는 요청이에요',
    UNKNOWN: '문제가 생겼어요',
    retry: '다시 시도',
  },
  source: '데이터: 서울특별시 (공공데이터포털)',
};

export type Strings = typeof ko;

const en: Strings = {
  search: {
    title: 'Find a bus',
    placeholder: 'Bus number (e.g. 472)',
    hint: 'Enter a bus number',
    empty: 'No route matches "{{query}}"',
    interval: 'Every {{min}} min',
    hours: 'First {{first}} · Last {{last}}',
  },
  routeType: {
    trunk: 'Trunk',
    branch: 'Branch',
    circular: 'Circular',
    express: 'Express',
    village: 'Village',
    airport: 'Airport',
    incheon: 'Incheon',
    gyeonggi: 'Gyeonggi',
    other: 'Other',
  },
  route: {
    title: 'Route',
    comingSoon: 'Stops and live positions are coming soon',
  },
  error: {
    NETWORK: 'No network connection',
    TIMEOUT: 'The server is slow to respond. It may be waking up',
    NOT_FOUND: 'Not found',
    UPSTREAM_AUTH: 'The bus data service rejected our credentials',
    UPSTREAM_QUOTA: "Today's bus data limit has been reached",
    UPSTREAM_UNAVAILABLE: 'The bus data service is not responding',
    REPLAY_MISS: 'This request is not in the demo data',
    UNKNOWN: 'Something went wrong',
    retry: 'Try again',
  },
  source: 'Data: Seoul Metropolitan Government (data.go.kr)',
};

const ja: Strings = {
  search: {
    title: '路線検索',
    placeholder: 'バス番号（例: 472）',
    hint: 'バス番号を入力してください',
    empty: '「{{query}}」の路線が見つかりません',
    interval: '{{min}}分間隔',
    hours: '始発 {{first}} · 終発 {{last}}',
  },
  routeType: {
    trunk: '幹線',
    branch: '支線',
    circular: '循環',
    express: '広域',
    village: 'マウル',
    airport: '空港',
    incheon: '仁川',
    gyeonggi: '京畿',
    other: 'その他',
  },
  route: {
    title: '路線詳細',
    comingSoon: '停留所一覧とリアルタイム位置は近日追加予定です',
  },
  error: {
    NETWORK: 'ネットワークに接続できません',
    TIMEOUT: 'サーバーの応答が遅れています。起動中の可能性があります',
    NOT_FOUND: '見つかりません',
    UPSTREAM_AUTH: 'バス情報サービスの認証に問題があります',
    UPSTREAM_QUOTA: '本日のバス情報の照会上限に達しました',
    UPSTREAM_UNAVAILABLE: 'バス情報サービスが応答しません',
    REPLAY_MISS: 'デモデータにないリクエストです',
    UNKNOWN: '問題が発生しました',
    retry: '再試行',
  },
  source: 'データ: ソウル特別市（公共データポータル）',
};

const zh: Strings = {
  search: {
    title: '线路搜索',
    placeholder: '公交线路号（例: 472）',
    hint: '请输入公交线路号',
    empty: '未找到“{{query}}”线路',
    interval: '每{{min}}分钟一班',
    hours: '首班 {{first}} · 末班 {{last}}',
  },
  routeType: {
    trunk: '干线',
    branch: '支线',
    circular: '循环',
    express: '广域',
    village: '社区',
    airport: '机场',
    incheon: '仁川',
    gyeonggi: '京畿',
    other: '其他',
  },
  route: {
    title: '线路详情',
    comingSoon: '站点列表和实时位置即将推出',
  },
  error: {
    NETWORK: '无法连接网络',
    TIMEOUT: '服务器响应缓慢，可能正在启动',
    NOT_FOUND: '未找到',
    UPSTREAM_AUTH: '公交信息服务认证出现问题',
    UPSTREAM_QUOTA: '今日公交信息查询次数已达上限',
    UPSTREAM_UNAVAILABLE: '公交信息服务无响应',
    REPLAY_MISS: '演示数据中没有此请求',
    UNKNOWN: '出现问题',
    retry: '重试',
  },
  source: '数据: 首尔特别市（公共数据门户）',
};

export const resources = { ko, en, ja, zh } as const;
export type Language = keyof typeof resources;
export const LANGUAGES = Object.keys(resources) as Language[];
