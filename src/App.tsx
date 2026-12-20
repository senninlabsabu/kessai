import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Liquid } from "liquid-gooey";
import { ThinkingOrb } from "thinking-orbs";
import { BorderBeam } from "border-beam";
import { VoiceBeam, useMicrophone } from "voice-glow";
import { VoiceRing, useMicrophone as useRingMic } from "voice-ring";
import { DistortionWave } from "distortion-waves";
import * as I from "./icons";

type Msg = { id: number; role: "user" | "assistant"; text: string; seconds?: number; animate?: boolean };
type Chat = { id: number; title: string; messages: Msg[] };

const NAV = [
  { label: "自動化", Icon: I.AutomationIcon },
  { label: "ライブラリ", Icon: I.LibraryIcon },
  { label: "プロジェクト", Icon: I.FolderIcon },
  { label: "Bot", Icon: I.BotIcon },
];

const SUGGESTIONS = ["週末のおすすめの過ごし方", "この文章を要約して", "旅行の持ち物リスト"];
const MODELS = ["ファスト", "思考", "Pro"];

const CODE_SAMPLE =
  "```env\nAPI_SECRET_KEY=ここに長いランダムな文字列\n```\n\nこの鍵は環境変数に保存し、リポジトリにはコミットしないようにします。";

const seedChats: Chat[] = [
  {
    id: 1,
    title: "明日の東京の天気",
    messages: [
      { id: 1, role: "user", text: "明日の東京の天気を教えて" },
      { id: 2, role: "assistant", text: "明日の東京は晴れ。最高気温は約12℃の見込みです。", seconds: 3 },
    ],
  },
  {
    id: 2,
    title: "APIキーの保存方法",
    messages: [
      { id: 3, role: "user", text: "APIキーを安全に保存したい" },
      { id: 4, role: "assistant", text: CODE_SAMPLE, seconds: 4 },
    ],
  },
  { id: 3, title: "週末の過ごし方", messages: [] },
  { id: 4, title: "文章の要約", messages: [] },
];

const mockReply = (q: string) =>
  `「${q}」について確認しました。\n\nこれはモックの返信です。実際の回答がここに、文字が順番に現れるように表示されます。`;

/* ---------- 小さな部品 ---------- */

function Typewriter({ text }: { text: string }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (n >= text.length) return;
    const t = window.setTimeout(() => setN((x) => x + 1), 22);
    return () => window.clearTimeout(t);
  }, [n, text]);
  return (
    <span className="pre">
      {text.slice(0, n)}
      {n < text.length && <span className="caret" />}
    </span>
  );
}

function CodeBlock({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="code">
      <div className="code-head">
        <span className="code-title">
          <I.CodeIcon size={15} /> コード
        </span>
        <button
          className="copy"
          aria-label="コピー"
          onClick={() => {
            navigator.clipboard?.writeText(code);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? <I.CheckIcon size={16} /> : <I.CopyIcon size={16} />}
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

function Formatted({ text }: { text: string }) {
  const parts = text.split(/```[\w-]*\n?/);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <CodeBlock key={i} code={part.replace(/\n$/, "")} />
        ) : part.trim() ? (
          <p key={i}>{part.trim()}</p>
        ) : null,
      )}
    </>
  );
}

function AssistantMessage({ m }: { m: Msg }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="msg assistant">
      {m.seconds !== undefined && (
        <>
          <button className="thought" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
            <I.BulbIcon size={16} />
            <span>考えた時間: {m.seconds}s</span>
            <I.ChevronRightIcon size={16} className={`chev ${open ? "rot" : ""}`} />
          </button>
          <div className={`collapse ${open ? "open" : ""}`}>
            <div className="inner">
              <p className="thought-body">入力内容を確認し、回答をまとめました。</p>
            </div>
          </div>
        </>
      )}
      <div className="answer">
        {m.animate && !m.text.includes("```") ? <Typewriter text={m.text} /> : <Formatted text={m.text} />}
      </div>
    </div>
  );
}

function Hero({ onPick }: { onPick: (s: string) => void }) {
  return (
    <div className="hero">
      <div className="hero-orb">
        <ThinkingOrb state="breathing" size={64} theme="dark" />
      </div>
      <h2>今日は何を調べましょう？</h2>
      <div className="chips">
        {SUGGESTIONS.map((s, i) => (
          <button key={s} className="chip" style={{ "--i": i } as CSSProperties} onClick={() => onPick(s)}>
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

function Wave() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" className="wave">
      <g fill="currentColor">
        <rect x="3" y="9" width="2.4" height="6" rx="1.2" />
        <rect x="7.2" y="5" width="2.4" height="14" rx="1.2" />
        <rect x="11.4" y="7" width="2.4" height="10" rx="1.2" />
        <rect x="15.6" y="3" width="2.4" height="18" rx="1.2" />
        <rect x="19.8" y="8" width="2.4" height="8" rx="1.2" />
      </g>
    </svg>
  );
}

/* ---------- サイドバー ---------- */

function Sidebar({
  open,
  chats,
  activeId,
  onSelect,
  onNew,
}: {
  open: boolean;
  chats: Chat[];
  activeId: number;
  onSelect: (id: number) => void;
  onNew: () => void;
}) {
  return (
    <aside className="sidebar" aria-hidden={!open}>
      <div className="side-top">
        <button className="circle-btn" aria-label="検索">
          <I.SearchIcon />
        </button>
      </div>

      <nav className="side-nav">
        {NAV.map(({ label, Icon }, i) => (
          <button key={label} className="nav-item" style={{ "--i": i } as CSSProperties}>
            <Icon size={22} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <div className="premium" style={{ "--i": 4 } as CSSProperties}>
        <I.SparkIcon size={22} />
        <div className="premium-text">
          <b>33%オフで</b>
          <b>Premium を入手</b>
          <small>新機能への早期アクセス</small>
        </div>
        <button className="premium-btn">オファー</button>
      </div>

      <div className="recent-label">最近</div>
      <ul className="recent">
        {chats.map((c, i) => (
          <li key={c.id}>
            <button
              className={`recent-item ${c.id === activeId ? "active" : ""}`}
              style={{ "--i": i + 5 } as CSSProperties}
              onClick={() => onSelect(c.id)}
            >
              {c.title}
            </button>
          </li>
        ))}
      </ul>

      <div className="side-foot">
        <button className="avatar" aria-label="アカウント">
          <I.UserIcon size={22} />
        </button>
        <button className="new-chat" onClick={onNew}>
          <I.ComposeIcon size={20} />
          チャット
        </button>
      </div>
    </aside>
  );
}

/* ---------- チャット画面 ---------- */

function ChatScreen({
  chat,
  thinking,
  onSend,
  onVoice,
}: {
  chat: Chat;
  thinking: boolean;
  onSend: (text: string) => void;
  onVoice: () => void;
}) {
  const [text, setText] = useState("");
  const [attachOpen, setAttachOpen] = useState(false);
  const [modelIdx, setModelIdx] = useState(0);
  const [modelOpen, setModelOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const mic = useMicrophone();

  useEffect(() => {
    const el = scrollRef.current;
    el?.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [chat.messages.length, thinking]);

  const resize = () => {
    const ta = taRef.current;
    if (!ta) return;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(ta.scrollHeight, 160)}px`;
  };

  const submit = () => {
    const t = text.trim();
    if (!t || thinking) return;
    onSend(t);
    setText("");
    requestAnimationFrame(resize);
  };

  const hasText = text.trim().length > 0;

  return (
    <>
      <div className="messages" ref={scrollRef}>
        {chat.messages.length === 0 && !thinking && <Hero onPick={(s) => onSend(s)} />}

        {chat.messages.map((m) =>
          m.role === "user" ? (
            <div key={m.id} className="msg user">
              {m.text}
            </div>
          ) : (
            <AssistantMessage key={m.id} m={m} />
          ),
        )}

        {thinking && (
          <div className="msg thinking-row">
            <ThinkingOrb state="searching" size={20} theme="dark" />
            <span>考えています</span>
            <span className="dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </div>
        )}
      </div>

      <footer className="composer">
        <VoiceBeam stream={mic.stream} type="mobile" theme="dark" strength={0.8}>
          <BorderBeam size="md" colorVariant="mono" strength={0.45} active={thinking} theme="dark">
            <div className="card">
              <textarea
                ref={taRef}
                rows={1}
                value={text}
                placeholder="何でも聞いてください"
                onChange={(e) => {
                  setText(e.target.value);
                  resize();
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    submit();
                  }
                }}
              />

              <div className="toolbar">
                <Liquid blur={8} contrast={20} fill="#1c1c1c">
                  <Liquid.Item x={0} y={0} transition="bouncy">
                    <button
                      className={`round ${attachOpen ? "is-open" : ""}`}
                      onClick={() => setAttachOpen((o) => !o)}
                      aria-label={attachOpen ? "閉じる" : "追加"}
                    >
                      {attachOpen ? <I.CloseIcon size={20} /> : <I.PlusIcon size={20} />}
                    </button>
                  </Liquid.Item>
                  {attachOpen && (
                    <Liquid.Item x={-52} y={0} transition="bouncy">
                      <button className="round" aria-label="画像を添付">
                        <I.ImageIcon size={20} />
                      </button>
                    </Liquid.Item>
                  )}
                </Liquid>

                <div className="model-wrap">
                  <button
                    className="model"
                    onClick={() => setModelOpen((o) => !o)}
                    aria-haspopup="listbox"
                    aria-expanded={modelOpen}
                  >
                    <I.BoltIcon size={16} />
                    {MODELS[modelIdx]}
                    <I.ChevronDownIcon size={15} className={`chev ${modelOpen ? "rot" : ""}`} />
                  </button>
                  <div className={`menu ${modelOpen ? "open" : ""}`} role="listbox">
                    {MODELS.map((m, i) => (
                      <button
                        key={m}
                        role="option"
                        aria-selected={i === modelIdx}
                        className={i === modelIdx ? "sel" : ""}
                        onClick={() => {
                          setModelIdx(i);
                          setModelOpen(false);
                        }}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                <span className="spacer" />

                <button
                  className="round"
                  aria-label={mic.state === "live" ? "録音を停止" : "音声入力"}
                  onClick={mic.state === "live" ? mic.stop : mic.start}
                >
                  {mic.state === "live" ? <I.StopIcon size={18} /> : <I.MicIcon size={20} />}
                </button>

                {hasText ? (
                  <button className="send-btn" onClick={submit} disabled={thinking} aria-label="送信">
                    <I.ArrowUpIcon size={20} />
                  </button>
                ) : (
                  <button className="voice-pill" onClick={onVoice}>
                    <Wave />
                    <span>話す</span>
                  </button>
                )}
              </div>
            </div>
          </BorderBeam>
        </VoiceBeam>
      </footer>
    </>
  );
}

/* ---------- 音声シート（全画面） ---------- */

function VoiceSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const mic = useRingMic();
  const [sent, setSent] = useState(false);
  const confirmBtn = useRef<HTMLButtonElement>(null);
  const listening = mic.state === "live";

  return (
    <section className={`voice-sheet ${open ? "open" : ""}`} aria-hidden={!open}>
      <div className="voice-top">
        <span className="voice-label">音声モード</span>
        <button className="circle-btn" onClick={onClose} aria-label="閉じる">
          <I.CloseIcon />
        </button>
      </div>

      <div className="voice-center">
        <DistortionWave
          revealed={sent}
          source={confirmBtn}
          type="vertical"
          palette="colorful"
          revealedContent={
            <div className="receipt">
              <div className="check">
                <I.CheckIcon size={26} />
              </div>
              <p>送信しました</p>
            </div>
          }
          overlay={
            <div className="overlay-bottom">
              <button
                ref={confirmBtn}
                className="confirm"
                onClick={() => {
                  setSent(true);
                  window.setTimeout(() => setSent(false), 2200);
                }}
              >
                この内容で送信
              </button>
            </div>
          }
          style={{ width: "100%", borderRadius: 28, overflow: "hidden" }}
        >
          <div className="voice-card">
            <VoiceRing size={250} state={listening ? "listening" : "idle"} stream={mic.stream} theme="dark" />
            <p className="voice-status">{listening ? "聞いています…" : "タップして話す"}</p>
            <button className="pill-btn" onClick={listening ? mic.stop : mic.start}>
              {listening ? "停止" : "話す"}
            </button>
          </div>
        </DistortionWave>
      </div>
    </section>
  );
}

/* ---------- アプリ本体 ---------- */

export default function App() {
  const [chats, setChats] = useState<Chat[]>(seedChats);
  const [activeId, setActiveId] = useState(1);
  const [sideOpen, setSideOpen] = useState(() => new URLSearchParams(window.location.search).get("side") === "1");
  const [voiceOpen, setVoiceOpen] = useState(
    () => new URLSearchParams(window.location.search).get("tab") === "voice",
  );
  const [thinkingFor, setThinkingFor] = useState<number | null>(null);
  const active = chats.find((c) => c.id === activeId) ?? chats[0];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSideOpen(false);
        setVoiceOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    document.body.style.overflow = sideOpen || voiceOpen ? "hidden" : "";
  }, [sideOpen, voiceOpen]);

  const newChat = () => {
    const id = Date.now();
    setChats((cs) => [{ id, title: "新しいチャット", messages: [] }, ...cs]);
    setActiveId(id);
  };

  const send = (chatId: number, text: string) => {
    if (thinkingFor !== null) return;
    setChats((cs) =>
      cs.map((c) =>
        c.id === chatId
          ? {
              ...c,
              title: c.messages.length === 0 ? text.slice(0, 16) : c.title,
              messages: [...c.messages, { id: Date.now(), role: "user", text }],
            }
          : c,
      ),
    );
    setThinkingFor(chatId);
    const seconds = 2 + Math.floor(Math.random() * 3);
    window.setTimeout(() => {
      setChats((cs) =>
        cs.map((c) =>
          c.id === chatId
            ? {
                ...c,
                messages: [
                  ...c.messages,
                  { id: Date.now() + 1, role: "assistant", text: mockReply(text), seconds, animate: true },
                ],
              }
            : c,
        ),
      );
      setThinkingFor(null);
    }, 1800);
  };

  return (
    <div className={`shell ${sideOpen ? "side-open" : ""}`}>
      <Sidebar
        open={sideOpen}
        chats={chats}
        activeId={activeId}
        onSelect={(id) => {
          setActiveId(id);
          setSideOpen(false);
        }}
        onNew={() => {
          newChat();
          setSideOpen(false);
        }}
      />
      <div className="scrim" onClick={() => setSideOpen(false)} aria-hidden="true" />

      <main className="panel">
        <header className="topbar">
          <button className="circle-btn" onClick={() => setSideOpen(true)} aria-label="メニューを開く">
            <I.MenuIcon />
          </button>
          <div className="title" key={active.title}>
            {active.title}
          </div>
          <button className="circle-btn" onClick={newChat} aria-label="新しいチャット">
            <I.ComposeIcon />
          </button>
        </header>

        <ChatScreen
          chat={active}
          thinking={thinkingFor === active.id}
          onSend={(t) => send(active.id, t)}
          onVoice={() => setVoiceOpen(true)}
        />
      </main>

      <VoiceSheet open={voiceOpen} onClose={() => setVoiceOpen(false)} />
    </div>
  );
}
