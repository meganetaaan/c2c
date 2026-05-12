export interface LlmTurnInput {
  agentName: string;
  agentDescription: string;
  topic: string;
  transcript: string[];
  peerName: string;
}

export interface LlmClient {
  completeTurn(input: LlmTurnInput): Promise<string>;
}

export class MockLlmClient implements LlmClient {
  async completeTurn(input: LlmTurnInput): Promise<string> {
    const lastLine = input.transcript.at(-1);
    if (input.agentName === "みお") {
      return lastLine === undefined
        ? "まいど、みおやで！初対面やけど遠慮いらんで、最近なにでテンション上がったん？"
        : "せやろせやろ！ほな次はもうちょい本音でいこか、れんはん、そこ気になってしゃあないわ！";
    }
    if (input.agentName === "れん") {
      return lastLine === undefined
        ? "ごきげんよう、れんと申しますの。世の中の普通には疎いのですけれど、どうぞお手柔らかに。"
        : "まあ、そういうものなのですね。わたくし、少し驚きましたけれど、興味深く存じますわ。";
    }
    if (lastLine === undefined) {
      return `はじめまして、${input.agentName}です。${input.agentDescription}です。${input.peerName}さんのことも教えてください。`;
    }
    return `${input.peerName}さん、ありがとうございます。${input.topic}の流れに合わせて、${input.agentName}からも少し話します。`;
  }
}

export class HttpLlmClient implements LlmClient {
  constructor(private readonly endpoint = "/api/turn") {}

  async completeTurn(input: LlmTurnInput): Promise<string> {
    const response = await fetch(this.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input)
    });
    if (!response.ok) {
      throw new Error(`LLM request failed with ${response.status}`);
    }
    const data: unknown = await response.json();
    if (!isTurnResponse(data)) {
      throw new Error("LLM response payload was invalid.");
    }
    return data.text;
  }
}

function isTurnResponse(value: unknown): value is { text: string } {
  return typeof value === "object" && value !== null && "text" in value && typeof value.text === "string";
}
