import { useMemo, useState } from "react";
import { HttpLlmClient, MockLlmClient } from "./simulator/llm";
import { inspectProtocol, type ProtocolInspection } from "./simulator/protocolClient";
import { runTwoAgentConversation, type SimulatorSnapshot } from "./simulator/scenario";
import "./styles.css";

export function App() {
  const [topic, setTopic] = useState("初対面の2人が自然に自己紹介する");
  const [mode, setMode] = useState<"mock" | "openai">("mock");
  const [snapshot, setSnapshot] = useState<SimulatorSnapshot | null>(null);
  const [inspection, setInspection] = useState<ProtocolInspection | null>(null);
  const [busy, setBusy] = useState(false);
  const [checkingProtocol, setCheckingProtocol] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const client = useMemo(() => (mode === "mock" ? new MockLlmClient() : new HttpLlmClient()), [mode]);
  const canContinue = snapshot !== null && !busy;

  async function runBatch(reset: boolean) {
    setBusy(true);
    setError(null);
    const initialSnapshot = reset ? undefined : snapshot ?? undefined;
    if (reset) {
      setSnapshot(null);
    }
    try {
      setSnapshot(
        await runTwoAgentConversation({
          llm: client,
          topic,
          turns: 4,
          now: new Date().toISOString(),
          initialSnapshot,
          onSnapshot: setSnapshot
        })
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unknown simulator error");
    } finally {
      setBusy(false);
    }
  }

  async function checkProtocol() {
    setCheckingProtocol(true);
    setError(null);
    try {
      setInspection(await inspectProtocol());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unknown protocol inspection error");
    } finally {
      setCheckingProtocol(false);
    }
  }

  return (
    <main className="shell">
      <section className="control">
        <div>
          <p className="eyebrow">C2C Protocol Simulator</p>
          <h1>Two-agent floor control</h1>
        </div>
        <label>
          <span>Topic</span>
          <input value={topic} onChange={(event) => setTopic(event.target.value)} />
        </label>
        <div className="toolbar">
          <div className="segmented" aria-label="LLM mode">
            <button className={mode === "mock" ? "active" : ""} onClick={() => setMode("mock")}>
              Mock
            </button>
            <button className={mode === "openai" ? "active" : ""} onClick={() => setMode("openai")}>
              OpenAI
            </button>
          </div>
          <button className="primary" onClick={() => void runBatch(true)} disabled={busy}>
            {busy ? "Running" : "Start"}
          </button>
        </div>
        <button className="secondary" onClick={() => void runBatch(false)} disabled={!canContinue}>
          Continue 4 turns
        </button>
        <button className="secondary" onClick={checkProtocol} disabled={checkingProtocol}>
          {checkingProtocol ? "Checking" : "Check protocol"}
        </button>
        {error && <p className="error">{error}</p>}
      </section>

      <section className="agents">
        {(inspection?.agents ?? snapshot?.agents ?? []).map((agent) => (
          <article className="agent" key={agent.agentId}>
            <div className="avatar">{agent.displayName.slice(0, 1)}</div>
            <div>
              <h2>{agent.displayName}</h2>
              <p>{agent.description}</p>
            </div>
          </article>
        ))}
      </section>

      <section className="protocol">
        <h2>Protocol inspector</h2>
        {inspection === null ? (
          <p className="empty">Check protocol to verify Discovery, A2A, Transport, and relay snapshot endpoints from the browser.</p>
        ) : (
          <>
            <div className="status-grid">
              <div>
                <span>Discovery</span>
                <strong>{inspection.hostCard.agentId}</strong>
              </div>
              <div>
                <span>A2A</span>
                <strong>{inspection.helloAccepted ? "accepted" : "rejected"}</strong>
              </div>
              <div>
                <span>Transport</span>
                <strong>{inspection.snapshot.events.length} event / {inspection.snapshot.decisions.length} decision</strong>
              </div>
              <div>
                <span>Agents</span>
                <strong>{inspection.agents.map((agent) => agent.agentId).join(", ")}</strong>
              </div>
            </div>
            {inspection.llmDebug && (
              <div className="status-grid">
                <div>
                  <span>LLM model</span>
                  <strong>{inspection.llmDebug.model}</strong>
                </div>
                <div>
                  <span>maxOutputTokens</span>
                  <strong>{inspection.llmDebug.maxOutputTokens}</strong>
                </div>
                <div>
                  <span>backend pid</span>
                  <strong>{inspection.llmDebug.pid}</strong>
                </div>
                <div>
                  <span>startedAt</span>
                  <strong>{inspection.llmDebug.startedAt}</strong>
                </div>
                <div>
                  <span>last response</span>
                  <strong>{inspection.llmDebug.lastResponseStatus ?? "none"} / {inspection.llmDebug.lastResponseOutputLength ?? 0} chars</strong>
                </div>
                <div>
                  <span>incomplete reason</span>
                  <strong>{inspection.llmDebug.lastIncompleteReason ?? "none"}</strong>
                </div>
              </div>
            )}
            <pre>{JSON.stringify(inspection.snapshot, null, 2)}</pre>
          </>
        )}
      </section>

      <section className="timeline">
        {snapshot === null ? (
          <p className="empty">Run the simulator to inspect AgentCard, HostDecision, ConversationEvent, and summary flow.</p>
        ) : (
          <>
            {snapshot.decisions.map((decision, index) => {
              const event = snapshot.events[index];
              return (
                <article className="turn" key={decision.decisionId}>
                  <p className="decision">
                    {decision.decisionType} / {decision.reasonCode} / speaker: {decision.selectedSpeaker}
                  </p>
                  {event && (
                    <div className="bubble">
                      <strong>{event.sender}</strong>
                      <span>{String(event.content)}</span>
                    </div>
                  )}
                </article>
              );
            })}
            <pre>{JSON.stringify(snapshot.summary, null, 2)}</pre>
          </>
        )}
      </section>
    </main>
  );
}
