# 軽量な複数具身体エージェント会話プロトコルの先行研究・標準・実装調査

## エグゼクティブサマリー

複数の「StackChan」型具身体エージェントが、同じ場で軽量に相互運用しながら会話するための要件を既存標準に照らして見ると、単一の既存仕様だけで必要条件を満たすものは見当たりません。現時点で最も近いのは **A2A** で、公開プロフィール、発見、認証要件、タスク指向のやり取り、拡張・カスタムバインディングの考え方まで揃っています。一方で **MCP** は agent-to-tool / host-to-server の標準であり、相手エージェントとの会話そのものよりも、外部ツールや資源接続の層に強い仕様です。古典系の **FIPA ACL**、**KQML**、**Contract Net** は、会話行為語彙や委譲・入札の発想として今でも有用ですが、現代的な discovery、transport profile、認証認可、具身体的ターンテイキングは別途設計が必要です。したがって最も現実的なのは、**A2A 風の AgentCard とセキュリティ宣言**、**FIPA/KQML 風の communicative acts**、**Contract Net 風の capability-based delegation**、そして **MQTT / WebSocket / WebRTC / Matrix / BLE** を deployment profile ごとに使い分ける層状設計です。 citeturn16view1turn14view2turn37view1turn18view1turn9view4turn27view0

学術研究の観点では、問題の中心は「どの LLM を使うか」よりも、**誰に向けられた発話かの同定**、**話者選択と重複発話の処理**、**非発話ターンの身体反応**、**途中参加・離脱・再同期**、**参加者間の関与の偏りをどう均すか**にあります。会話分析の古典研究、対話管理の体系的レビュー、Waseda 系の multiparty facilitation robot、Osaka University / Ishiguro Lab の複数ロボット協調、最近の Furhat や病院ロボットの multi-party system は、いずれも「司会役に相当する floor-control / host decision が first-class で必要」という方向で収束しています。 citeturn22search8turn23search8turn22search2turn21search17turn36view4turn23search6turn6search15

そのため、軽量プロトコルの最小コアは、**Discovery**、**Session Handshake**、**Conversation Semantics**、**Delegation**、**Capability Grant** の五層に分けるのが妥当です。具体的には、`AgentCard`、`AgentHello`、`ConversationInvite`、`CapabilityGrant`、`ConversationEvent`、`HostDecision`、`StateSummary` を最小オブジェクトとし、`ConversationEvent.act` には `request` / `inform` / `propose` / `agree` / `refuse` / `not-understood` を残しつつ、具身体会話に必要な `reaction` / `handoff` / `hostPrompt` / `join` / `leave` を追加するのがよい、というのが本調査の結論です。これは既存標準の延長として実装しやすく、イベント会場の一時ネットワークから、スマホ同伴の P2P、管理されたクラウド relay までスケールさせやすい構成です。 citeturn26view0turn13view0turn13view4turn37view1turn9view4turn33search4

## 背景と問題設定

出発点となる問題設定は、複数の「うちの子／よその子」が、内部実装を共有せず、公開プロフィールと capability だけを交換して、自己紹介・話題の受け渡し・司会進行付きの会話を成立させたい、というものです。元記事ではこの問題を **transport**、**discovery**、**handshake**、**turn-taking / orchestration**、**発展的協調** に分解しており、この分解は既存標準との対応付けにも有効です。特に「巨大な一枚岩プロトコル」ではなく「層状」にするという発想は、独自ファームウェア、スマホ companion、ブラウザ simulator、クラウド proxy が混在する前提に適しています。 citeturn26view0

この種の会話は、一般的な chat protocol や tool protocol より難しい条件を持ちます。最近の multi-party social robot 研究では、ロボットは複数話者を認識し、addressee を推定し、重なった発話をさばき、誰が次に話すかを選び、場合によっては複数の floor をまたいで対話構造を扱う必要があると整理されています。対話管理のレビューでも、HRI では physical situatedness と multimodality が対話管理方式の選択に直接影響するとされています。 citeturn23search6turn22search15turn22search2

日本語圏の先行研究は、この問題の実装的な難しさをかなり早い段階から明示していました。Waseda の facilitation robot 研究は、三者・四者会話で生じる「置いてけぼり」や engagement density の不均衡を、ロボットが第四の参加者あるいは媒介者として調整する枠組みを提案しました。大阪大学系の CommU 複数ロボット研究は、音声認識の失敗があっても、**事前にスケジュールされた turn-taking** によって人が会話の一貫性を感じられることを報告しています。これは、LLM の品質以前に **floor 制御を構造化イベントとして持つ必要** を示す強い実証です。 citeturn21search17turn36view4turn20search2

なお、本報告では **deployment scale、latency budget、trust model は未指定** と仮定します。この条件では、単一設計よりも **profile-based design** が有効です。つまり、LAN 上の軽量 demo、スマホ経由の P2P、managed relay 付きの公開イベント運用で、同じ意味論を共有しつつ transport と security profile だけ差し替えられることが重要です。これは A2A の custom binding、MCP の transport 分離、Matrix の federated room model などと整合的です。 citeturn13view4turn27view1turn29view0

## 標準・ACL・既存プロトコルのサーベイ

一次資料として有用なのは、urlA2A Protocol仕様turn7search11、urlMCP仕様turn0search1、urlMQTT 5.0 OASIS Standardturn4search4、urlWebRTC W3C Recommendationturn4search1、urlMatrix Specificationturn4search2、urlBluetooth Core Specificationturn5search1、urlRFC 6762 mDNSturn34search0、urlRFC 6763 DNS-SDturn7search1、urlRFC 8615 Well-Known URIsturn7search2、および urlGoogle Cloud の日本語A2A解説turn37view2 です。

A2A は、AgentCard、supported interfaces、security schemes、task / artifact / history、push notification、custom binding、extension までを持つ点で、現行仕様の中では最も「相手エージェントに会いに行く」ための骨格が整っています。AgentCard には `name`、`description`、`supportedInterfaces`、`capabilities`、`securitySchemes`、入出力 media type、`skills` があり、production では HTTPS URL を前提とした interface 宣言が推奨されています。さらに A2A は `/.well-known/agent-card.json` を標準 discovery location とし、custom binding も AgentCard に URI と URL を載せて宣言できます。これらは StackChan 向けの軽量プロトコルにそのまま借りやすい要素です。 citeturn13view0turn13view2turn10view1turn13view4

ただし A2A のコアは、あくまで **独立エージェント間の task collaboration** です。仕様の first-class object は `Task`、`TaskStatus`、`Artifact`、`Message`、`TaskStatusUpdateEvent` などであり、Session 内の「司会役」「誰が今話すべきか」「誰はうなずきだけにするか」を表す専用 primitive はありません。A2A 自身も、そうした追加構造は extension や custom binding で足せる設計を採っています。したがって、A2A は最有力の土台ではあるものの、**embodied multi-agent turn-taking の完成形そのものではない**と評価するのが妥当です。 citeturn10view4turn13view4turn33search9

MCP は、JSON-RPC 2.0、stateful connection、capability negotiation を基盤に、server 側が `resources`、`prompts`、`tools` を提供し、client 側が `sampling`、`roots`、`elicitation` を提供する host–client–server 構造です。標準 transport は stdio と Streamable HTTP で、authorization は OAuth 2.1、Protected Resource Metadata、Authorization Server Metadata / OIDC discovery による discovery を必須化しています。これは「会話相手」を見つける標準というより、**会話エージェントが自分の道具箱へ接続する標準**です。したがって StackChan 型の会話層ではなく、**各 Agent の内部 tool / resource 接続層**に置くのが自然です。 citeturn14view2turn27view1turn9view11

FIPA ACL と KQML は、現代の LLM agent protocol から見ると古典ですが、依然として重要な知見を持っています。FIPA Communicative Act Library は `accept-proposal`、`query-if`、`query-ref`、`propose`、`proxy`、`not-understood` などの communicative act を体系化し、その意味論を定義しました。KQML は performative と content を分け、`:sender`、`:receiver`、`:reply-with`、`:in-reply-to`、`:language`、`:ontology` などのキーワードでメッセージを構造化しました。その一方で KQML は transport assumption として **順序保証された reliable point-to-point message passing** を置いており、discovery、現代的 web security、具身体反応、同席会話の floor 制御までは射程に入っていません。 citeturn37view1turn18view1

Contract Net は、さらに焦点が絞られています。Reid Smith の原論文は、distributed problem solver における task-sharing、resource allocation、focus のための negotiation protocol として Contract Net を位置づけています。これは、会話そのものの規格ではなく、**「誰がこの問いに答えられるか」を募集し、bid を受け、実行主体を選ぶ**という delegation primitive です。したがって、multi-agent 会話全体の基盤よりも、**Host が専門分野持ちエージェントへ handoff する局面**に非常によく適合します。 citeturn9view4

| 標準 | 主対象 | そのまま借りられる要素 | 具身体 multi-agent turn-taking で不足する点 | 出典 |
|---|---|---|---|---|
| A2A | agent-to-agent 協調 | AgentCard、skills、securitySchemes、custom binding、task / artifact / history | host / floor-control の専用 primitive がない。task 中心で、同席会話の司会判断は extension 側に落ちる | citeturn13view0turn13view2turn13view4turn16view1 |
| MCP | host–client–server の tool / resource 接続 | JSON-RPC、capability negotiation、OAuth discovery、consent 原則 | peer 会話や inter-agent 発話交代ではなく、道具接続層の標準 | citeturn14view2turn27view1turn9view11 |
| FIPA ACL / CAL | communicative act の意味論 | `request` / `inform` / `propose` / `agree` / `refuse` / `not-understood` 等の語彙 | discovery、transport profile、認証認可、embodiment が薄い | citeturn37view1 |
| KQML | performative-based ACL | performative/content 分離、language / ontology / reply linkage | reliable point-to-point 前提で、現代的 relay / federation / device bootstrap を持たない | citeturn18view1 |
| Contract Net | 分散委譲・入札 | capability-based bidding、award、task allocation | 継続的会話、相づち、重複発話処理、参加状態管理を扱わない | citeturn9view4 |

以上を踏まえると、標準の使い分けは明確です。**公開プロフィールと security 宣言は A2A から、tool access は MCP から、メッセージ act は FIPA/KQML から、専門分担の handoff は Contract Net から借りる**のが最も整合的です。これは元記事の「既存標準から部品を借りる」という考え方とも一致します。 citeturn26view0turn16view1turn14view2turn37view1turn9view4

## 学術研究のサーベイ

学術文献は、大きく四つの流れに分かれます。第一に、Sacks らに始まる **turn-taking の基礎理論**。第二に、Skantze や Reimann らの **対話管理・HRI レビュー**。第三に、addressee selection や multi-floor parsing のような **会話構造推定**。第四に、Matsuyama、Addlesee、Abbo、Hunt らの **具身体システム実装研究**です。重要なのは、これらが別々の問題ではなく、最終的には「誰に向けられた、どの floor の、どのタイミングの発話か」を machine-readable に持つ必要がある点で収束していることです。 citeturn22search8turn23search8turn22search2turn23search5turn22search15turn23search6turn24search0

| 研究 | 問題設定 | 主な貢献 | StackChan 型プロトコルへの示唆 | 出典 |
|---|---|---|---|---|
| Sacks, Schegloff, Jefferson (1974) | 人間会話の turn-taking 基礎理論 | turn-taking を local, party-administered, interactionally controlled な仕組みとして定式化 | turn は中央集権的 scheduler 固定ではなく、局所情報で更新される必要がある | citeturn22search8 |
| Skantze (2021) | conversational systems / HRI の turn-taking 総説 | end-of-turn detection、割り込み、turn-taking cues、multi-party HRI を整理 | 発話終了判定だけでなく gaze・間・割り込みも protocol 上の event として意識すべき | citeturn23search8 |
| Reimann et al. (2024) | HRI における dialogue management の systematic review | DM の種類、能力、評価法、physical situatedness / multimodality の課題を整理 | LLM だけでは不十分で、対話管理と embodiment の明示的設計が必要 | citeturn22search2turn22search10 |
| Ouchi & Tsuboi (2016) / Zhang et al. (2017) | multi-party conversation の addressee / response selection | 話者・宛先・応答選択を学習問題として定式化 | `targetParticipants` を first-class に持つべき根拠になる | citeturn23search5turn23search1 |
| Matsuyama et al. (2015) | 四者会話での engagement density 調整 | robot が fourth participant として関与密度を制御 | `HostDecision.reasonCode` や `selectedSpeaker` が必要であることを示す | citeturn21search17turn23search3 |
| Kawano et al. (2023) | collaborative robot navigation における multi-floor dialogue | floor をまたぐ dialogue structure parsing を提案 | `conversationId` だけでなく floor / thread / reference の概念が将来的に必要 | citeturn22search15turn22search3 |
| Addlesee et al. (2024) | 病院で患者・同伴者・ロボットの multi-party conversation | multimodal spoken dialogue system を実環境で導入 | 医療・接客系では transcript visibility と addressee 制御が重要 | citeturn6search15turn22search13 |
| Abbo et al. (2025/2026) | social robot の open-ended multi-party conversation | DOA、speaker diarisation、face recognition、LLM を統合した Furhat 実装 | 実時間性と認識誤りを前提に、host 層と perception 層を分離すべき | citeturn23search6turn19search6 |
| Hunt et al. (2024) | human-in-the-loop multi-robot coordination | peer-to-peer dialogical planning と役割合意 | Contract-Net 的 delegation を会話に埋め込む設計が有効 | citeturn24search0turn24search3 |

日本語圏の示唆として特に重要なのは、Waseda の facilitation robot 系列と、Osaka University / Ishiguro Lab の複数ロボット turn-taking 実験です。前者は「会話の活性化」や「参加の最大化」を、後者は「ASR が不完全でも coherence を感じさせる」ことを前面に出しており、どちらも **LLM の賢さより先に orchestration が必要** だと示しています。さらに大阪大学の ResOU でも、複数ロボット対話制御によって「対話感」が高まったことが広報されています。これは StackChan 的な玩具・展示・接客ユースケースに非常に近い実証です。 citeturn21search17turn36view4turn20search2

## 実装・トランスポート・発見方式のサーベイ

実装面のポイントは、「意味論」と「運搬手段」を分けることです。A2A でさえ custom binding を前提にしており、MCP も stdio と Streamable HTTP を分離しています。したがって、軽量具身体会話プロトコルも、**transport-neutral な event model を定めた上で、LAN、P2P、broker、federation、bootstrap を profile 化する**のがよい設計です。代表的な transport 一次資料は、urlWebSocket RFC 6455turn30search1、urlMQTT 5.0 OASIS Standardturn4search4、urlWebRTC W3C Recommendationturn4search1、urlMatrix Specificationturn4search2、urlBluetooth Core Specificationturn5search1 です。 citeturn13view4turn27view1

| 方式 | 性質 | 長所 | 制約 | プロトコル適合性 | 出典 |
|---|---|---|---|---|---|
| WebSocket | TCP 上の双方向全二重、HTTP upgrade 付き | 実装が簡単で LAN demo に向く | NAT 越え・離脱再接続・履歴永続化は別設計 | 最小 profile の本命。JSON event をそのまま流しやすい | citeturn30search1turn30search3 |
| MQTT | 軽量 client-server pub/sub、IoT 向け | constrained device に向く、topic-based で fan-out しやすい | 会話意味論、addressee、history、権限は上位で設計が必要 | M5Stack クラスの組込み実装に有力 | citeturn27view0turn8search3 |
| WebRTC | peer-to-peer、DataChannel、音声向き | 低遅延、音声と data の併用が可能 | signaling が規定外、NAT 越えに STUN/TURN が要る | smartphone / browser companion で有力 | citeturn28view1turn28view3turn35search0turn35search1turn35search2 |
| Matrix | federated room/event model、履歴・招待・E2EE | room、invite、history、federation が既にある | 軽量デバイスには重い。capability semantics は別層が必要 | managed / community relay として有用 | citeturn29view0turn27view2turn27view3 |
| BLE 広告 + GATT | 近接 discovery と接続後 service discovery | ペアリング前の bootstrap に強い、近接性が身体性と相性良い | 広告は connectionless / unreliable、長い会話や音声には不向き | discovery / invite bootstrap 専用に向く | citeturn38view3turn31view3turn38view4 |
| Managed relay | 単独標準ではなく設計パターン | 認証、監査、永続化、運用 UI を足しやすい | relay 固有仕様に閉じると相互運用性が落ちる | あくまで transport profile として位置づけるべき | citeturn26view0turn13view4turn29view0 |

実装プロジェクトを見ると、**JADE** は FIPA 準拠の async messaging と yellow-pages discovery を持つ classic MAS platform であり、**SPADE** は XMPP ベースの presence-aware multi-agent framework です。これらは「会話の意味論」よりも **presence、discovery、async message passing** の重要性を示します。対して **Open-RMF** は「複数フリートの robot interoperability」「task queue」「conflict-free resource scheduling」を提供しますが、会話行為そのものは扱いません。**Furhat** は multi-party interaction と複数人物追跡を積極的に前面に出しており、体のある会話エージェントの実装基盤として実務的です。さらに **CommU 複数ロボット** と **病院 multi-party SDS** は、実環境で host / orchestration に近い層がなければ会話が崩れることを示しています。 citeturn36view1turn36view2turn36view3turn36view5turn36view4turn6search15turn23search6

発見方式については、A2A の AgentCard が最も整理されています。A2A の discovery topic は、Agent Card を中心に、well-known URI、registry / catalog、direct configuration を discovery strategy として整理しています。IETF では `/.well-known/` が RFC 8615 で予約され、mDNS / DNS-SD は local link 上の zero-config service discovery を SRV / TXT で実現します。Matrix も `.well-known/matrix/client` による auto-discovery を採っています。BLE では advertising が one-to-many の availability broadcast を担い、接続後は GATT によって service framework を探索できます。QR コード自体はネットワーク標準ではありませんが、out-of-band bootstrap としては非常に実用的で、元記事のユースケースとも合います。 citeturn33search4turn10view1turn9view10turn34search0turn9view9turn29view1turn38view3turn31view3turn26view0

## セキュリティ・プライバシー・権限委譲

A2A のセキュリティ方針は明快で、**「認証と認可は transport / web security 層で扱い、A2A の意味論には埋め込まない」** という立場です。AgentCard 自体には OpenAPI 由来の `securitySchemes` を載せられ、API key、HTTP auth、OAuth 2.0、OIDC、mTLS を宣言できます。さらに A2A には `extendedAgentCard` があり、公開 card では出さない skill や詳細を、認証後にだけ返す運用が可能です。JWS 署名付きの AgentCard も定義されているため、public discovery metadata の改ざん検知にも使えます。これは StackChan 向けでもそのまま有効で、**「公開プロフィールは見せるが、内部 prompt・記憶・秘密の rule は見せない」** という元記事の境界設定とよく一致します。 citeturn11view1turn13view2turn13view3turn11view3turn10view0turn11view4turn26view0

MCP はさらに強く、OAuth 2.1、Protected Resource Metadata、Authorization Server Metadata / OIDC Discovery を要求し、同時に **user consent、data privacy、tool safety、sampling controls** を原則として明示しています。とくに「ツール実行前の明示同意」「送信 prompt と結果の可視性制御」「protocol 自体は同意を強制できないが、実装は robust consent flow を組み込むべき」という姿勢は、複数具身体エージェント会話での `canUseHostTools` や `transcriptVisibility` の設計にそのまま応用できます。 citeturn9view11turn14view4turn14view5

Matrix は、federated event stream の上に E2EE を載せ、Olm / Megolm を group encryption に使います。また、Client-Server API には OAuth 系の scope token と privilege system があり、event body は untrusted data として扱うべきだと明記されています。MQTT は逆に、仕様が authn / authz / privacy 技術を固定せず、実装側に secure communication option を委ねています。したがって、MQTT を transport として使う場合は、会話参加権限や transcript 可視性を **application-layer grant** として別に持たないと不十分です。BLE は link-layer / connection bootstrap には便利ですが、会話単位のきめ細かな権限委譲には向きません。 citeturn27view3turn27view2turn29view3turn8search3turn27view0turn38view3

以上を踏まえると、実用的な権限モデルは **三層** に分けるのがよいと考えられます。第一層は transport identity で、「その Agent / companion / operator が誰か」を確認する層です。第二層は resource / tool scope で、「どの道具や知識源に触れてよいか」を決める層です。第三層は conversation-floor scope で、「この会話で話せるか」「相づちだけか」「host の transcript 全文か要約だけか」「host tool を代理実行できるか」を決める層です。A2A と MCP の security model をそのまま会話用に潰すのではなく、**conversation-scoped capability grant** を独立オブジェクトとして持つ方が、最小権限・短寿命・明示 revoke の運用をしやすくなります。 citeturn11view1turn13view3turn9view11turn14view4turn26view0

## ギャップ・オープン問題と推奨最小仕様

最大のギャップは、既存標準のどれもが **host decision / floor control を第一級オブジェクトとして持っていない** ことです。A2A は task collaboration に強く、MCP は tool connectivity に強く、FIPA/KQML は message semantics に強く、Contract Net は task bidding に強いのですが、**同じ物理空間で複数の embodied agent が自然に話すための「司会判断」「非発話反応」「参加状態」「再同期要約」** は、いずれもコア仕様の外側にあります。学術研究ではまさにその部分が難所として繰り返し報告されているため、ここを自前拡張の中心に置くべきです。 citeturn13view4turn16view1turn14view2turn37view1turn9view4turn23search8turn23search6turn21search17

推奨する層構成は次のとおりです。**Discovery 層**では A2A 風 AgentCard を `/.well-known/agent-card.json`、mDNS/DNS-SD、QR、BLE advertisement のいずれかで配布します。**Session 層**では `AgentHello` と `ConversationInvite` で session nonce、参加 role、transport profile、初期 `CapabilityGrant` に合意します。**Conversation 層**では FIPA 由来の act 語彙を持つ `ConversationEvent` を流します。**Orchestration 層**では `HostDecision` を別オブジェクトにして、`selectedSpeaker`、`targetParticipants`、`reasonCode`、`visibleUtterance`、`nonSpeakingReactions` を持たせます。**Delegation 層**では Contract Net 風に `propose`、`acceptProposal`、`refuse` を用いて専門分担を回します。これにより、「会話」と「司会判断」と「道具の代理実行」を混ぜずに済みます。 citeturn10view1turn33search4turn34search0turn9view9turn38view3turn37view1turn9view4turn26view0

最小メッセージ型としては、`AgentCard`、`AgentHello`、`ConversationInvite`、`CapabilityGrant`、`ConversationEvent`、`HostDecision`、`ParticipantState`、`ConversationStateSummary` を推奨します。`ConversationEvent.act` には少なくとも `hello`、`invite`、`request`、`inform`、`propose`、`agree`、`refuse`、`not-understood`、`failure`、`reaction`、`handoff`、`join`、`leave` を入れるべきです。`HostDecision.reasonCode` は `explicitAddress`、`roleMatch`、`capabilityMatch`、`topicPlan`、`safetyFallback`、`manualOverride` 程度から始めるのがよく、将来 `engagementRebalance` や `latencyRecovery` を増やせます。これは Matsuyama 型の engagement balancing や CommU 型の schedule-based coherence を表現しやすくします。 citeturn37view1turn9view4turn21search17turn36view4

transport profile は三つに分けるのが現実的です。**Local profile** は mDNS / QR + WebSocket、**Embedded brokered profile** は mDNS / BLE + MQTT、**Companion media profile** は QR / deep link + WebRTC + STUN/TURN です。history や federation が必要な場合だけ、**Managed room profile** として Matrix や独自 relay を被せます。A2A の custom binding 機構を借りれば、これらを `protocolBinding` URI として宣言できます。つまり、**意味論は固定し、binding だけ差し替える** という基本方針です。 citeturn13view4turn34search0turn30search1turn27view0turn28view1turn35search0turn35search1turn29view0

以下は、既存標準を踏まえた **提案シーケンス** です。A2A の AgentCard discovery、MCP 的な tool 分離、FIPA / Contract Net 的な semantic act、そして HostDecision を分離した形になっています。 citeturn10view1turn16view1turn14view2turn37view1turn9view4

```mermaid
sequenceDiagram
    participant D as Discoverer
    participant A as Agent A
    participant H as Host
    participant B as Agent B

    D->>A: Discover AgentCard (.well-known / mDNS / QR / BLE)
    A-->>D: AgentCard
    D->>A: AgentHello(sessionNonce, profile, transportHints)
    A-->>D: AgentHelloAck

    H->>A: ConversationInvite(conversationId, requestedRole, CapabilityGrant)
    A-->>H: InviteResponse(agree | refuse)

    H->>B: ConversationInvite(conversationId, requestedRole, CapabilityGrant)
    B-->>H: InviteResponse(agree | refuse)

    H->>A: HostDecision(selectedSpeaker=A, targetParticipants=[B])
    A->>B: ConversationEvent(act="inform" | "request" | "propose")
    B->>H: ConversationEvent(act="agree" | "refuse" | "reaction")

    H->>B: HostDecision(selectedSpeaker=B, reasonCode="handoff")
    B->>A: ConversationEvent(act="handoff" | "inform")

    alt capability-based delegation
        H->>A: ConversationEvent(act="request", content="Who can answer this?")
        A-->>H: ConversationEvent(act="propose", confidence=0.85)
        B-->>H: ConversationEvent(act="propose", confidence=0.42)
        H->>A: HostDecision(reasonCode="capabilityMatch", selectedSpeaker=A)
    end
```

データモデルは、**Conversation** を中心に **Participant**、**CapabilityGrant**、**ConversationEvent**、**HostDecision** がぶら下がる形がわかりやすいです。`AgentCard` は参加者の静的プロフィールであり、会話中の state は別 object にすべきです。 citeturn13view0turn13view2turn11view3turn26view0

```mermaid
erDiagram
    AgentCard ||--o{ Participant : instantiates
    Conversation ||--o{ Participant : has
    Conversation ||--o{ ConversationEvent : contains
    Conversation ||--o{ HostDecision : governs
    Conversation ||--o{ CapabilityGrant : scopes
    Participant ||--o{ ConversationEvent : sends
    Participant ||--o{ CapabilityGrant : receives
    HostDecision }o--|| Participant : selectsSpeaker
    HostDecision }o--o{ Participant : targets
```

以下の最小スキーマは、A2A の AgentCard / securitySchemes / interface 宣言、FIPA 系 act vocabulary、Contract Net 的 delegation、multi-party HRI 研究で必要とされた addressee・host・state summary の観点を統合したものです。JSON Schema としては intentionally minimal で、厳密な media type registry や署名方式は profile ごとに追加すれば足ります。 citeturn13view0turn13view2turn13view3turn37view1turn9view4turn23search6turn21search17

```json
{
  "$id": "https://example.org/schema/agent-card.json",
  "type": "object",
  "required": [
    "protocolVersion",
    "agentId",
    "displayName",
    "supportedTransports",
    "capabilities"
  ],
  "properties": {
    "protocolVersion": { "type": "string" },
    "agentId": { "type": "string" },
    "displayName": { "type": "string" },
    "description": { "type": "string" },
    "avatar": {
      "type": "object",
      "properties": {
        "kind": { "enum": ["image", "face-summary"] },
        "url": { "type": "string" },
        "summary": { "type": "string" }
      },
      "additionalProperties": false
    },
    "speechStyle": { "type": "string" },
    "supportedTransports": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["kind"],
        "properties": {
          "kind": {
            "enum": ["websocket", "mqtt", "webrtc", "matrix", "ble", "relay"]
          },
          "endpoint": { "type": "string" },
          "topic": { "type": "string" },
          "roomId": { "type": "string" },
          "bindingUri": { "type": "string" }
        },
        "additionalProperties": false
      }
    },
    "capabilities": {
      "type": "object",
      "properties": {
        "canSpeak": { "type": "boolean" },
        "supportsAudioRef": { "type": "boolean" },
        "supportsReaction": { "type": "boolean" },
        "supportsHandoff": { "type": "boolean" },
        "supportsProposal": { "type": "boolean" },
        "supportsSummaryResume": { "type": "boolean" }
      },
      "additionalProperties": false
    },
    "jobs": {
      "type": "array",
      "items": { "type": "string" }
    },
    "skills": {
      "type": "array",
      "items": { "type": "string" }
    },
    "auth": {
      "type": "object",
      "properties": {
        "schemes": {
          "type": "array",
          "items": { "enum": ["none", "bearer", "oauth2", "oidc", "mtls"] }
        },
        "publicCardOnly": { "type": "boolean" }
      },
      "additionalProperties": false
    },
    "signatures": {
      "type": "array",
      "items": { "type": "string" }
    }
  },
  "additionalProperties": false
}
```

```json
{
  "$id": "https://example.org/schema/conversation-event.json",
  "type": "object",
  "required": [
    "protocolVersion",
    "conversationId",
    "eventId",
    "timestamp",
    "sender",
    "targets",
    "act",
    "contentType",
    "content"
  ],
  "properties": {
    "protocolVersion": { "type": "string" },
    "conversationId": { "type": "string" },
    "eventId": { "type": "string" },
    "previousEventId": { "type": "string" },
    "timestamp": { "type": "string", "format": "date-time" },
    "sender": { "type": "string" },
    "targets": {
      "type": "array",
      "items": { "type": "string" }
    },
    "act": {
      "enum": [
        "hello",
        "invite",
        "request",
        "inform",
        "propose",
        "agree",
        "refuse",
        "not-understood",
        "failure",
        "reaction",
        "handoff",
        "join",
        "leave",
        "summary"
      ]
    },
    "contentType": {
      "enum": ["text/plain", "application/json", "audio/ref"]
    },
    "content": {},
    "confidence": { "type": "number", "minimum": 0, "maximum": 1 },
    "visibility": {
      "enum": ["public", "participants", "host-only"]
    },
    "expiresAt": { "type": "string", "format": "date-time" },
    "signature": { "type": "string" }
  },
  "additionalProperties": false
}
```

```json
{
  "$id": "https://example.org/schema/host-decision.json",
  "type": "object",
  "required": [
    "decisionId",
    "conversationId",
    "timestamp",
    "hostType",
    "decisionType",
    "targetParticipants"
  ],
  "properties": {
    "decisionId": { "type": "string" },
    "conversationId": { "type": "string" },
    "timestamp": { "type": "string", "format": "date-time" },
    "hostType": {
      "enum": ["policy", "systemVoice", "agentParticipant", "operator"]
    },
    "hostRuntime": {
      "enum": ["edge", "companion", "cloud", "operatorConsole"]
    },
    "decisionType": {
      "enum": [
        "selectSpeaker",
        "yieldTurn",
        "setAddressee",
        "requestReactionOnly",
        "openBidding",
        "acceptProposal",
        "safetyStop",
        "suspendParticipant",
        "resumeParticipant",
        "publishSummary"
      ]
    },
    "selectedSpeaker": { "type": "string" },
    "targetParticipants": {
      "type": "array",
      "items": { "type": "string" }
    },
    "reasonCode": {
      "enum": [
        "explicitAddress",
        "roleMatch",
        "capabilityMatch",
        "topicPlan",
        "engagementRebalance",
        "latencyRecovery",
        "safetyFallback",
        "manualOverride"
      ]
    },
    "visibleUtterance": { "type": "string" },
    "nonSpeakingReactions": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["participant", "reaction"],
        "properties": {
          "participant": { "type": "string" },
          "reaction": { "type": "string" }
        },
        "additionalProperties": false
      }
    }
  },
  "additionalProperties": false
}
```

```json
{
  "$id": "https://example.org/schema/capability-grant.json",
  "type": "object",
  "required": [
    "grantId",
    "conversationId",
    "issuer",
    "subject",
    "issuedAt",
    "expiresAt",
    "permissions"
  ],
  "properties": {
    "grantId": { "type": "string" },
    "conversationId": { "type": "string" },
    "issuer": { "type": "string" },
    "subject": { "type": "string" },
    "issuedAt": { "type": "string", "format": "date-time" },
    "expiresAt": { "type": "string", "format": "date-time" },
    "permissions": {
      "type": "object",
      "properties": {
        "canSpeak": { "type": "boolean" },
        "canReceiveDirectedSpeech": { "type": "boolean" },
        "canPerformOwnShellReactions": { "type": "boolean" },
        "canUseOwnBusinessTools": { "type": "boolean" },
        "canUseHostTools": { "type": "boolean" },
        "transcriptVisibility": {
          "enum": ["none", "summary", "full"]
        }
      },
      "additionalProperties": false
    },
    "allowedToolScopes": {
      "type": "array",
      "items": { "type": "string" }
    },
    "revocable": { "type": "boolean" },
    "signature": { "type": "string" }
  },
  "additionalProperties": false
}
```

この提案を一文でまとめると、**「Discovery は A2A 風、道具接続は MCP 風、会話 act は FIPA/KQML 風、専門委譲は Contract Net 風、そして不足している HostDecision と CapabilityGrant を軽量拡張として足す」** のが、もっとも軽く、相互運用しやすく、既存研究とも整合する設計です。 citeturn16view1turn14view2turn37view1turn18view1turn9view4turn23search8turn23search6