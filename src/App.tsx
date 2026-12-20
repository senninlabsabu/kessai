import { useRef, useState } from "react";
import { Liquid } from "liquid-gooey";
import { ThinkingOrb } from "thinking-orbs";
import { BorderBeam } from "border-beam";
import { VoiceBeam, useMicrophone } from "voice-glow";
import { VoiceRing, useMicrophone as useRingMic } from "voice-ring";
import { DistortionWave } from "distortion-waves";

type Message = { id: number; role: "user" | "assistant"; text: string };

const initialMessages: Message[] = [
  { id: 1, role: "user", text: "明日の東京の天気を教えて" },
  { id: 2, role: "assistant", text: "明日の東京は晴れ。最高気温は約12℃の見込みです。" },
];

const SUGGESTIONS = ["週末のおすすめの過ごし方", "この文章を要約して", "旅行の持ち物リスト"];

function ChatView() {
  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const mic = useMicrophone();

  const send = (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text || thinking) return;
    setMessages((m) => [...m, { id: Date.now(), role: "user", text }]);
    setInput("");
    setThinking(true);
    setTimeout(() => {
      setThinking(false);
      setMessages((m) => [
        ...m,
        { id: Date.now() + 1, role: "assistant", text: "（モックの返信です）" },
      ]);
    }, 2200);
  };

  return (
    <section className="chat">
      <header className="glass topbar">
        <div className="brand">
          <ThinkingOrb state={thinking ? "searching" : "breathing"} size={20} theme="dark" />
          <span>AI Chat</span>
        </div>
        <span className="status">{thinking ? "考え中" : "オンライン"}</span>
      </header>

      <main className="messages">
        {messages.length <= 2 && !thinking && (
          <div className="hero">
            <ThinkingOrb state="breathing" size={64} theme="dark" />
            <h2>今日は何を調べましょう？</h2>
            <div className="chips">
              {SUGGESTIONS.map((s) => (
                <button key={s} className="glass chip" onClick={() => send(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) => (
          <div key={m.id} className={`bubble ${m.role} ${m.role === "assistant" ? "glass" : ""}`}>
            {m.text}
          </div>
        ))}

        {thinking && (
          <div className="bubble assistant glass thinking">
            <ThinkingOrb state="searching" size={20} theme="dark" />
            <span>考えています…</span>
          </div>
        )}
      </main>

      <footer className="composer">
        <div className="actions">
          <Liquid blur={8} contrast={20} fill="#1a1a1a">
            <Liquid.Item x={0} y={0} transition="bouncy">
              <button className="round-btn" onClick={() => setMenuOpen((o) => !o)} aria-label="メニュー">
                {menuOpen ? "×" : "+"}
              </button>
            </Liquid.Item>
            {menuOpen && (
              <Liquid.Item x={-58} y={0} transition="bouncy">
                <button className="round-btn small" aria-label="画像を添付">
                  ▣
                </button>
              </Liquid.Item>
            )}
          </Liquid>
        </div>

        <VoiceBeam stream={mic.stream} type="mobile" theme="dark" strength={0.8}>
          <BorderBeam size="md" colorVariant="mono" strength={0.45} active={thinking} theme="dark">
            <div className="input-pill glass">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && send()}
                placeholder="メッセージを入力"
              />
              <button
                className="mic"
                onClick={mic.state === "live" ? mic.stop : mic.start}
                aria-label="音声入力"
              >
                {mic.state === "live" ? "■" : "🎙"}
              </button>
              <button className="send" onClick={() => send()} disabled={!input.trim() || thinking} aria-label="送信">
                ↑
              </button>
            </div>
          </BorderBeam>
        </VoiceBeam>
      </footer>
    </section>
  );
}

function VoiceScreen() {
  const mic = useRingMic();
  const [sent, setSent] = useState(false);
  const confirmBtn = useRef<HTMLButtonElement>(null);

  return (
    <section className="voice">
      <DistortionWave
        revealed={sent}
        source={confirmBtn}
        type="vertical"
        palette="colorful"
        revealedContent={
          <div className="glass receipt">
            <div className="check">✓</div>
            <p>送信しました</p>
          </div>
        }
        overlay={
          <div className="overlay-bottom">
            <button
              ref={confirmBtn}
              className="glass confirm"
              onClick={() => {
                setSent(true);
                setTimeout(() => setSent(false), 2400);
              }}
            >
              この内容で送信
            </button>
          </div>
        }
        style={{ width: "100%", borderRadius: 28, overflow: "hidden" }}
      >
        <div className="glass voice-card">
          <VoiceRing
            size={240}
            state={mic.state === "live" ? "listening" : "idle"}
            stream={mic.stream}
            theme="dark"
          />
          <button className="pill-btn" onClick={mic.state === "live" ? mic.stop : mic.start}>
            {mic.state === "live" ? "停止" : "話す"}
          </button>
        </div>
      </DistortionWave>
    </section>
  );
}

export default function App() {
  const [mode, setMode] = useState<"chat" | "voice">(() =>
    new URLSearchParams(window.location.search).get("tab") === "voice" ? "voice" : "chat",
  );
  return (
    <div className="app">
      <div className="ambient" aria-hidden />
      <nav className="glass tabs">
        <button onClick={() => setMode("chat")} className={mode === "chat" ? "on" : ""}>チャット</button>
        <button onClick={() => setMode("voice")} className={mode === "voice" ? "on" : ""}>音声</button>
      </nav>
      {mode === "chat" ? <ChatView /> : <VoiceScreen />}
    </div>
  );
}
