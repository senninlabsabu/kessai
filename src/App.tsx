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

function ChatView() {
  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState(false);
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const sendBtn = useRef<HTMLButtonElement>(null);
  const mic = useMicrophone();

  const send = () => {
    const text = input.trim();
    if (!text) return;
    setMessages((m) => [...m, { id: Date.now(), role: "user", text }]);
    setInput("");
    setThinking(true);
    setTimeout(() => {
      setThinking(false);
      setMessages((m) => [
        ...m,
        { id: Date.now() + 1, role: "assistant", text: "（モックの返信です）" },
      ]);
    }, 2000);
  };

  return (
    <div className="chat">
      <header className="chat-header">
        <ThinkingOrb state={thinking ? "searching" : "breathing"} size={20} />
        <span>AI Chat</span>
      </header>

      <main className="messages">
        {messages.map((m) => (
          <div key={m.id} className={`bubble ${m.role}`}>
            {m.text}
          </div>
        ))}
        {thinking && (
          <div className="bubble assistant thinking">
            <ThinkingOrb state="searching" size={20} />
            <span>考え中…</span>
          </div>
        )}
      </main>

      <footer className="composer">
        <Liquid blur={6} contrast={18} fill="#fff">
          <Liquid.Item
            x={open ? -54 : 0}
            y={open ? -34 : 0}
            transition="bouncy"
          >
            <button className="round-btn" onClick={() => setOpen((o) => !o)}>
              ＋
            </button>
          </Liquid.Item>
        </Liquid>

        <BorderBeam size="md" colorVariant="colorful" strength={0.7} active={thinking}>
          <VoiceBeam stream={mic.stream}>
            <div className="input-card">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && send()}
                placeholder="メッセージを入力"
              />
              <button
                className="mic"
                onClick={mic.state === "live" ? mic.stop : mic.start}
              >
                {mic.state === "live" ? "■" : "🎙"}
              </button>
            </div>
          </VoiceBeam>
        </BorderBeam>

        <DistortionWave
          revealed={sent}
          source={sendBtn}
          type="vertical"
          palette="colorful"
          revealedContent={<div className="receipt">送信しました ✓</div>}
          overlay={
            <button
              ref={sendBtn}
              className="send-btn"
              onClick={() => {
                send();
                setSent(true);
                setTimeout(() => setSent(false), 2400);
              }}
            >
              送信
            </button>
          }
          style={{ borderRadius: 16, overflow: "hidden" }}
        >
          <div className="send-hint">Enterまたは送信で送る</div>
        </DistortionWave>
      </footer>
    </div>
  );
}

function VoiceScreen() {
  const mic = useRingMic();
  return (
    <div className="voice">
      <VoiceRing size={240} state={mic.state === "live" ? "listening" : "idle"} stream={mic.stream} />
      <button onClick={mic.state === "live" ? mic.stop : mic.start}>
        {mic.state === "live" ? "停止" : "話す"}
      </button>
    </div>
  );
}

export default function App() {
  const [mode, setMode] = useState<"chat" | "voice">("chat");
  return (
    <div className="app">
      <nav className="tabs">
        <button onClick={() => setMode("chat")} className={mode === "chat" ? "on" : ""}>チャット</button>
        <button onClick={() => setMode("voice")} className={mode === "voice" ? "on" : ""}>音声</button>
      </nav>
      {mode === "chat" ? <ChatView /> : <VoiceScreen />}
    </div>
  );
}
