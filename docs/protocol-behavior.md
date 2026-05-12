# C2C プロトコル詳細挙動

この資料は、このリポジトリで実装している C2C ローカルプロファイルの挙動を、実装準拠で説明するものです。対象コードは主に `src/protocol/*`、`src/simulator/*`、`server/*` です。

現在の実装は大きく 2 本立てです。

- ブラウザ会話シミュレータ: `runTwoAgentConversation()` が `HostDecision` と `ConversationEvent` をローカルに進める
- HTTP relay / inspector: Discovery、A2A、Transport の各 endpoint を叩いてメッセージ検証と保存を行う

この 2 つは同じ schema と builder を共有しますが、現時点では同一の実行経路ではありません。つまり、シミュレータで進んだ会話が自動で relay に publish されるわけではありません。

## 実装範囲

このコードベースで実装済みなのは次の範囲です。

- Discovery
  - `GET /.well-known/agent-card.json`
  - `GET /api/agents`
- A2A 風 handshake
  - `POST /api/a2a/hello`
  - `POST /api/conversations/:conversationId/invites`
  - `POST /api/conversations/:conversationId/accept`
- Transport relay
  - `POST /api/conversations/:conversationId/events`
  - `POST /api/conversations/:conversationId/decisions`
  - `GET /api/conversations/:conversationId`
- Floor control
  - `chooseNextSpeaker()`
  - `decideTurn()`
- Conversation state
  - `ParticipantState`
  - `ConversationStateSummary`
- LLM turn generation
  - `POST /api/turn`

逆に、まだ未実装なのは次の範囲です。

- 実 agent 間の WebSocket / MQTT / WebRTC 常時接続
- relay から browser simulator へのリアルタイム配信
- session open 結果の永続化
- invite / grant に基づく厳密な runtime 権限制御

## レイヤー構成

```mermaid
flowchart TB
  UI[Browser UI] --> SIM[Conversation Simulator]
  UI --> INSPECT[Protocol Inspector]

  SIM --> ORCH[Floor Control]
  SIM --> STATE[Conversation State]
  SIM --> LLM[Turn Generator /api/turn]

  INSPECT --> API[Express API]
  API --> DISC[Discovery]
  API --> A2A[A2A Handshake]
  API --> RELAY[Protocol Relay]
  RELAY --> MEM[InMemoryTransportAdapter]

  DISC --> CARD[AgentCard]
  A2A --> HELLO[AgentHello]
  A2A --> INVITE[ConversationInvite]
  A2A --> GRANT[CapabilityGrant]
  ORCH --> DECISION[HostDecision]
  STATE --> SUMMARY[ConversationStateSummary]
  SIM --> EVENT[ConversationEvent]
  MEM --> EVENT
  MEM --> DECISION
```

## 主要オブジェクト

| オブジェクト | 役割 | 主な生成場所 |
|---|---|---|
| `AgentCard` | 静的プロフィール。transport、capability、skill を宣言する | `createLocalAgentCard()`, `ProtocolRelay.registerAgent()` |
| `AgentHello` | session 開始時の自己申告 | `createAgentHello()`, `/api/a2a/hello` |
| `CapabilityGrant` | 会話単位の権限束 | `createCapabilityGrant()` |
| `ConversationInvite` | 会話への参加招待 | `createConversationInvite()`, `/invites` |
| `HostDecision` | 今回誰が話すか、なぜそうしたか | `decideTurn()`, `/decisions` |
| `ConversationEvent` | 実際の発話や反応 | `createConversationEvent()`, `/events` |
| `ParticipantState` | 参加中か、最後の event は何か | `applyEventToParticipants()` |
| `ConversationStateSummary` | 直近 event の要約 | `summarizeConversation()` |

## データモデル

```mermaid
erDiagram
  AgentCard ||--o{ ParticipantState : "instantiates"
  Conversation ||--o{ ParticipantState : "has"
  Conversation ||--o{ CapabilityGrant : "scopes"
  Conversation ||--o{ ConversationInvite : "issues"
  Conversation ||--o{ HostDecision : "records"
  Conversation ||--o{ ConversationEvent : "records"
  ParticipantState ||--o{ ConversationEvent : "sends"
  HostDecision }o--|| ParticipantState : "selectedSpeaker"
```

ポイントは次のとおりです。

- `AgentCard` は静的プロフィールで、会話中の状態は持ちません
- 会話中の状態は `ParticipantState` と `ConversationStateSummary` に分かれます
- `HostDecision` と `ConversationEvent` は別ストリームです
- `CapabilityGrant` は session / conversation 単位で付与されるので、`AgentCard` に埋め込みません

## Discovery の挙動

### 1. host の公開カード

`GET /.well-known/agent-card.json` は host の `AgentCard` を返します。ここで返すのは relay を持つ host 自身のカードです。

- `agentId: "host"`
- `skills: ["floor-control", "relay"]`
- `supportedTransports: [{ kind: "relay", endpoint: "http://localhost:8787", ... }]`

### 2. 登録済み agent の列挙

`GET /api/agents` は relay に登録済みの `AgentCard` 一覧を返します。デフォルトでは次の 3 体がいます。

- `host`
- `mio`
- `ren`

`?skill=...` を付けると、その skill を持つ agent のみ返します。HTTP endpoint 側の絞り込み条件は「skill 一致」のみです。

### 3. 純粋関数としての互換フィルタ

別に `discoverCompatibleAgents()` という純粋関数もあり、こちらは次を満たす card だけを返します。

- `protocolVersion === "0.1.0"`
- `capabilities.canSpeak === true`
- `supportedTransports` に `websocket` がある
- `requiredSkill` を満たす

これは helper であり、現状の `/api/agents` endpoint そのものはこの関数を使っていません。

```mermaid
sequenceDiagram
  participant Browser
  participant API
  participant Relay

  Browser->>API: GET /.well-known/agent-card.json
  API->>Relay: agentCard("host")
  Relay-->>API: host AgentCard
  API-->>Browser: AgentCard

  Browser->>API: GET /api/agents?skill=protocol
  API->>Relay: discoverAgents("protocol")
  Relay-->>API: registered AgentCards
  API-->>Browser: { agents }
```

## Session / A2A handshake の挙動

session 開始は 2 層あります。

- 純粋関数 `openSession()`: Hello / Grant / Invite をまとめて作る
- relay endpoint 群: 受け取った Hello / Invite を検証する

### 1. `openSession()`

`openSession(conversationId, hostId, agents, issuedAt, expiresAt)` は、各 agent について次を生成します。

1. `AgentHello`
2. `CapabilityGrant`
3. `ConversationInvite`

この関数はオブジェクトを返すだけで、relay に保存しません。browser simulator では会話開始時に呼ばれますが、返り値は UI に直接表示していません。

### 2. `POST /api/a2a/hello`

`AgentHello` を受け取り、schema に合っていれば `accepted: true` を返します。ここでは invite との整合性までは見ません。

### 3. `POST /api/conversations/:conversationId/invites`

`CapabilityGrant` を受け取り、それを内包する `ConversationInvite` を発行します。relay はこれを `conversationId:subject` のキーで保持します。

### 4. `POST /api/conversations/:conversationId/accept`

`hello` と `agentId` を受け取り、事前に発行済み invite と照合します。失敗理由は次のいずれかです。

- `invalid-agent-hello`
- `invalid-conversation-invite`
- `grant-subject-mismatch`

つまり、この accept で見ているのは「その agent が、その grant の subject 本人か」です。

```mermaid
sequenceDiagram
  participant Host
  participant Relay
  participant Agent

  Agent->>Relay: POST /api/a2a/hello AgentHello
  Relay-->>Agent: accepted / invalid-agent-hello

  Host->>Relay: POST /api/conversations/{id}/invites CapabilityGrant
  Relay->>Relay: ConversationInvite を生成して保存
  Relay-->>Host: invite

  Agent->>Relay: POST /api/conversations/{id}/accept { hello, agentId }
  Relay->>Relay: invite 取得 + grant.subject と hello.agentId を照合
  Relay-->>Agent: accepted + invite / reject reason
```

## Floor control の挙動

floor control は `src/protocol/orchestration.ts` にあります。実際に話者を選ぶのは `chooseNextSpeaker()`、その結果を `HostDecision` に落とすのが `decideTurn()` です。

### 1. 話者選択ルール

`chooseNextSpeaker(agents, state, explicitTarget?)` は次の順で決めます。

1. `explicitTarget` があり、その agent が存在すればその人を選ぶ
2. そうでなければ直前の話者 `lastSpeaker` 以外を候補にする
3. 候補が空なら全 agent を候補に戻す
4. `turnIndex % pool.length` で 1 人選ぶ

つまり、通常時は「直前と同じ話者を避けつつローテーション」、handoff 時は「明示指名を優先」です。

### 2. `HostDecision` の内容

`decideTurn()` は `HostDecision` を次の値で生成します。

- `decisionType: "selectSpeaker"`
- `selectedSpeaker: 選ばれた agentId`
- `targetParticipants: 選ばれなかった全員`
- `hostType: "policy"`
- `hostRuntime: "companion"`
- `reasonCode`
  - 通常時: `"topicPlan"`
  - 直前 event が `handoff` のとき: `"explicitAddress"`
- `nonSpeakingReactions`
  - 非話者全員に `{ reaction: "listen" }`

### 3. `handoff` の扱い

`previousEvent.act === "handoff"` のときは `previousEvent.content` を次話者候補として使います。ここでは `content` を agentId 文字列として扱っています。

```mermaid
stateDiagram-v2
  [*] --> ReadPreviousEvent
  ReadPreviousEvent --> ExplicitTarget: previousEvent.act == handoff
  ReadPreviousEvent --> Rotate: otherwise
  ExplicitTarget --> SelectSpeaker
  Rotate --> SelectSpeaker
  SelectSpeaker --> BuildHostDecision
  BuildHostDecision --> [*]
```

## シミュレータの会話進行

browser simulator の本体は `runTwoAgentConversation()` です。ここでは relay を経由せず、同じ schema を使ってローカルに会話を進めます。

### 実際のループ

1. `createDefaultAgents()` で `みお` と `れん` を作る
2. `openSession()` を呼ぶ
3. `ParticipantState[]` を初期化する
4. 各 turn で `decideTurn()` を呼ぶ
5. 選ばれた話者について `llm.completeTurn()` を呼ぶ
6. 返ってきた発話を `ConversationEvent(act="inform")` にする
7. `applyEventToParticipants()` で参加状態を更新する
8. `summarizeConversation()` で summary を作る
9. `onSnapshot` があれば毎 turn 呼ぶ

### 生成される event の特徴

現状の simulator が自動生成する `ConversationEvent` は次の形です。

- `act: "inform"`
- `contentType: "text/plain"`
- `targets: [peer.agentId]`
- `visibility: "participants"`
- `previousEventId` で 1 本の鎖を作る

つまり schema 上は `request`、`reaction`、`handoff`、`summary` などを表現できますが、デフォルト simulator が通常発話として出すのは今のところ `inform` だけです。

```mermaid
sequenceDiagram
  participant UI as Browser UI
  participant SIM as Simulator
  participant ORCH as Floor Control
  participant LLM as LLM Client
  participant STATE as State Logic

  UI->>SIM: Start / Continue 4 turns
  loop for each turn
    SIM->>ORCH: decideTurn(previousEvent, floorState)
    ORCH-->>SIM: HostDecision(selectSpeaker)
    SIM->>LLM: completeTurn(agentName, peerName, transcript, topic)
    LLM-->>SIM: utterance text
    SIM->>STATE: applyEventToParticipants(event)
    SIM->>STATE: summarizeConversation(last 5 events)
    SIM-->>UI: snapshot update
  end
```

## Transport relay の挙動

relay 側では `ProtocolRelay` と `InMemoryTransportAdapter` が event / decision を扱います。

### 1. publish

- `POST /api/conversations/:conversationId/events`
  - `ConversationEvent` schema を検証
  - `kind: "conversation-event"` として transport に積む
- `POST /api/conversations/:conversationId/decisions`
  - `HostDecision` schema を検証
  - `kind: "host-decision"` として transport に積む

### 2. subscribe

`InMemoryTransportAdapter.subscribe(conversationId, listener)` はプロセス内 listener を登録します。該当 conversation の publish が来ると即時に通知します。

ただし、この subscribe を browser まで届ける WebSocket / SSE はまだありません。今の UI は `GET /api/conversations/:conversationId` で snapshot を見るだけです。

### 3. history / snapshot

transport はメッセージを配列で保持し、`conversationId` ごとにフィルタします。snapshot では次を返します。

- `agents`
- `events`
- `decisions`

ここで重要なのは、relay の保存単位は `TransportMessage[]` であり、`events[]` と `decisions[]` は snapshot 時に後から分解している点です。

```mermaid
sequenceDiagram
  participant Browser
  participant API
  participant Relay
  participant Transport

  Browser->>API: POST /api/conversations/{id}/events
  API->>Relay: publishEvent(payload)
  Relay->>Transport: publish({ kind: conversation-event, payload })

  Browser->>API: POST /api/conversations/{id}/decisions
  API->>Relay: publishDecision(payload)
  Relay->>Transport: publish({ kind: host-decision, payload })

  Browser->>API: GET /api/conversations/{id}
  API->>Relay: snapshot(id)
  Relay->>Transport: history(id)
  Transport-->>Relay: TransportMessage[]
  Relay-->>API: { agents, events, decisions }
  API-->>Browser: snapshot
```

## 参加状態と summary の更新

`ParticipantState` はかなり小さい state です。

- `participantId`
- `role`
- `present`
- `lastEventId`

`applyEventToParticipants()` が見るのは event sender だけです。

- `act === "leave"` なら `present = false`
- `act === "join"` なら `present = true`
- それ以外は `present` を維持
- 常に sender の `lastEventId` を更新

`summarizeConversation()` は直近 5 event だけを見て、次を作ります。

- `recentEventIds`
- `summary`
  - 形式は `sender:act | sender:act | ...`

この summary は長文要約ではなく、再同期やデバッグのための極小メタ情報です。

```mermaid
flowchart LR
  EVENT[ConversationEvent] --> APPLY[applyEventToParticipants]
  APPLY --> PARTICIPANTS[ParticipantState[]]
  EVENT --> WINDOW[last 5 events]
  WINDOW --> SUMMARY[summarizeConversation]
  PARTICIPANTS --> SUMMARYOBJ[ConversationStateSummary]
  SUMMARY --> SUMMARYOBJ
```

## schema 上の拡張点

この実装は最小構成ですが、schema はそれより少し先まで見ています。

- `ConversationEvent.act`
  - `request`, `propose`, `agree`, `refuse`, `reaction`, `handoff`, `summary` などを定義済み
- `HostDecision.decisionType`
  - `yieldTurn`, `requestReactionOnly`, `openBidding`, `acceptProposal`, `publishSummary` などを定義済み
- `CapabilityGrant.permissions`
  - `canUseHostTools`
  - `transcriptVisibility`
  - `canPerformOwnShellReactions`

ただし、現状の UI / simulator が常用しているのは次の部分だけです。

- `HostDecision.decisionType = "selectSpeaker"`
- `ConversationEvent.act = "inform"`
- `reasonCode = "topicPlan" | "explicitAddress"`

## endpoint 一覧

| Endpoint | 役割 |
|---|---|
| `GET /.well-known/agent-card.json` | host の `AgentCard` を返す |
| `GET /api/health` | health check |
| `GET /api/debug/llm` | 現在の LLM 設定と直近レスポンス状態を返す |
| `GET /api/agents` | relay 登録済み agent を列挙する |
| `POST /api/agents` | `AgentCard` を登録する |
| `POST /api/a2a/hello` | `AgentHello` を検証する |
| `POST /api/conversations/:conversationId/invites` | `ConversationInvite` を発行する |
| `POST /api/conversations/:conversationId/accept` | invite 付き handshake を受理する |
| `POST /api/conversations/:conversationId/events` | `ConversationEvent` を publish する |
| `POST /api/conversations/:conversationId/decisions` | `HostDecision` を publish する |
| `GET /api/conversations/:conversationId` | relay 上の snapshot を返す |
| `POST /api/turn` | 1 turn 分の発話を生成する |

## 現状の制約

この資料を読むうえで重要な制約を最後にまとめます。

1. simulator の会話ループと relay の transport ループは、同じ schema を使うが別経路
2. transport kind として `websocket` や `mqtt` を schema に持つが、常時接続 transport はまだ未配線
3. `openSession()` はオブジェクト生成だけで、session state machine ではない
4. `HostDecision` は第一級オブジェクトとして分離しているが、現状の自動運用は `selectSpeaker` 中心

そのため、この実装は「プロトコル意味論を先に固定し、transport と session enforcement を後から差し込める形」に寄せたローカル実装だと理解するのが正確です。
