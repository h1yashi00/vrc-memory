import { useCallback, useEffect, useRef, useState } from 'react'
import type { AppState, AskResult, SearchHit, Session, Utterance } from '../../shared/types'

type Tab = 'record' | 'ask' | 'search'

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

export default function App() {
  const [state, setState] = useState<AppState | null>(null)
  const [tab, setTab] = useState<Tab>('record')
  const [utterances, setUtterances] = useState<Utterance[]>([])
  const [sessions, setSessions] = useState<Session[]>([])
  const [note, setNote] = useState('')
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState<AskResult | null>(null)
  const [topics, setTopics] = useState<string[]>([])
  const [selectedText, setSelectedText] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [hits, setHits] = useState<SearchHit[]>([])
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const selectedTextRef = useRef('')
  const askRef = useRef<HTMLTextAreaElement>(null)
  const recordingRef = useRef(false)
  selectedTextRef.current = selectedText

  const refresh = useCallback(async () => {
    const next = await window.vrcMemory.getState()
    setState(next)
    setSessions(await window.vrcMemory.listSessions())
    setUtterances(await window.vrcMemory.recentUtterances(80))
  }, [])

  useEffect(() => {
    void refresh()
    const offState = window.vrcMemory.onState((next) => {
      setState(next)
      recordingRef.current = next.recording
    })
    const offUtterance = window.vrcMemory.onUtterance((utterance) => {
      setUtterances((current) => [...current, utterance])
    })
    const offHotkey = window.vrcMemory.onHotkey((name) => {
      if (name === 'ask') {
        setTab('ask')
        askRef.current?.focus()
      }
      if (name === 'topics') {
        setTab('ask')
        void runTopics()
      }
      if (name === 'draft') void runDraft()
      if (name === 'publish') void runPublish()
    })
    return () => {
      offState()
      offUtterance()
      offHotkey()
    }
  }, [])

  useEffect(() => {
    recordingRef.current = Boolean(state?.recording)
  }, [state?.recording])

  useEffect(() => {
    if (!state?.recording) return
    let cancelled = false
    let context: AudioContext | null = null
    let processor: ScriptProcessorNode | null = null
    let stream: MediaStream | null = null

    const start = async () => {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
        video: false,
      })
      if (cancelled) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      context = new AudioContext()
      const source = context.createMediaStreamSource(stream)
      processor = context.createScriptProcessor(4096, 1, 1)
      const sampleRate = context.sampleRate
      let speech: number[] = []
      let speaking = false
      let silence = 0
      const threshold = 0.012
      const silenceFrames = Math.round((sampleRate / 4096) * 1.1)

      processor.onaudioprocess = (event) => {
        if (!recordingRef.current) return
        const input = event.inputBuffer.getChannelData(0)
        let sum = 0
        for (let i = 0; i < input.length; i++) sum += input[i] * input[i]
        const rms = Math.sqrt(sum / input.length)
        if (rms > threshold) {
          speaking = true
          silence = 0
          speech.push(...input)
        } else if (speaking) {
          speech.push(...input)
          silence += 1
          if (silence >= silenceFrames && speech.length > sampleRate * 0.6) {
            const chunk = speech.slice()
            speech = []
            speaking = false
            silence = 0
            void window.vrcMemory.transcribeChunk(chunk, sampleRate).catch((err: unknown) => {
              setError(err instanceof Error ? err.message : String(err))
            })
          }
        } else if (speech.length > sampleRate * 12) {
          speech = speech.slice(-Math.floor(sampleRate * 2))
        }
      }
      source.connect(processor)
      processor.connect(context.destination)
    }

    void start().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : 'マイクを開けませんでした')
    })

    return () => {
      cancelled = true
      processor?.disconnect()
      void context?.close()
      stream?.getTracks().forEach((track) => track.stop())
    }
  }, [state?.recording])

  async function runAsk(prompt?: string) {
    const q = (prompt ?? question).trim()
    if (!q) return
    setBusy(true)
    setError('')
    try {
      const result = await window.vrcMemory.ask(q)
      setAnswer(result)
      setSelectedText(result.publishable)
      setStatus('答えはまだ自分だけに見えています')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function runTopics() {
    setBusy(true)
    setError('')
    try {
      const result = await window.vrcMemory.suggestTopics()
      setTopics(result.topics)
      if (result.topics[0]) setSelectedText(result.topics[0])
      setTab('ask')
      setStatus('ネタはまだ公開していません。確認してから下書き／公開してください')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function runDraft() {
    const text = selectedTextRef.current.trim()
    if (!text) {
      setError('下書きする文がありません')
      return
    }
    setBusy(true)
    setError('')
    try {
      const sent = await window.vrcMemory.draftChatbox(text)
      setStatus(`キーボードに下書きしました（頭上には出ていません）: ${sent}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  async function runPublish() {
    const text = selectedTextRef.current.trim()
    if (!text) {
      setError('公開する文がありません')
      return
    }
    if (!window.confirm('近くの人にも見えます。Chatbox に公開しますか？')) return
    setBusy(true)
    setError('')
    try {
      const sent = await window.vrcMemory.publishChatbox(text)
      setStatus(`公開しました: ${sent}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  if (!state) return <div className="boot">読み込み中…</div>

  if (!state.consentAccepted) {
    return (
      <div className="consent">
        <p className="rec-dot" aria-hidden />
        <h1>VRC Memory</h1>
        <p>このアプリは<strong>自分のマイクだけ</strong>を聞きます。他人の声は録りません。</p>
        <p>書き起こしは PC 内です。質問への回答だけ Vercel AI Gateway に送ります。生の音声はクラウドに上げません。</p>
        <p>頭上チャットは、あなたが「公開する」まで周囲に見えません。</p>
        <button type="button" onClick={() => void window.vrcMemory.acceptConsent().then(setState)}>
          自分の声だけ録ることに同意する
        </button>
      </div>
    )
  }

  return (
    <div className="app">
      <header>
        <div className="brand">
          <span className={state.recording ? 'rec on' : 'rec'} />
          <div>
            <h1>VRC Memory</h1>
            <p>{state.recording ? '記録中 · 自分のマイクのみ' : '停止中'}</p>
          </div>
        </div>
        <button
          type="button"
          className={state.recording ? 'danger' : 'primary'}
          onClick={() => void window.vrcMemory.toggleRecording().then(() => refresh())}
        >
          {state.recording ? '記録を停止' : '記録を開始'}
        </button>
      </header>

      <p className="hint">STT: {state.sttStatus}</p>

      <label className="field">
        ワールド名（任意）
        <input
          value={state.worldName}
          onChange={(event) => {
            const value = event.target.value
            setState({ ...state, worldName: value })
            void window.vrcMemory.setWorldName(value)
          }}
          placeholder="今いるワールド"
        />
      </label>

      <nav>
        <button type="button" className={tab === 'record' ? 'active' : ''} onClick={() => setTab('record')}>
          記録
        </button>
        <button type="button" className={tab === 'ask' ? 'active' : ''} onClick={() => setTab('ask')}>
          聞く
        </button>
        <button type="button" className={tab === 'search' ? 'active' : ''} onClick={() => setTab('search')}>
          探す
        </button>
      </nav>

      {tab === 'record' && (
        <section>
          <form
            onSubmit={(event) => {
              event.preventDefault()
              void window.vrcMemory.addNote(note).then(() => setNote(''))
            }}
          >
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="手動メモ（今この話題を保存）"
            />
            <button type="submit">保存</button>
          </form>
          <ol className="log">
            {utterances.slice().reverse().map((item) => (
              <li key={item.id}>
                <time>{formatTime(item.createdAt)}</time>
                {item.text}
              </li>
            ))}
          </ol>
        </section>
      )}

      {tab === 'ask' && (
        <section>
          <textarea
            ref={askRef}
            rows={3}
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="さっきの話何だっけ / この場のネタを3つ"
          />
          <div className="row">
            <button type="button" disabled={busy} onClick={() => void runAsk()}>
              聞く
            </button>
            <button type="button" disabled={busy} onClick={() => void runTopics()}>
              ネタを出す
            </button>
          </div>
          {answer && (
            <article className="card">
              <h2>答え（自分だけ）</h2>
              <p>{answer.text}</p>
            </article>
          )}
          {topics.length > 0 && (
            <article className="card">
              <h2>ネタ（未公開）</h2>
              <ul>
                {topics.map((topic) => (
                  <li key={topic}>
                    <button type="button" className="link" onClick={() => setSelectedText(topic)}>
                      {topic}
                    </button>
                  </li>
                ))}
              </ul>
            </article>
          )}
        </section>
      )}

      {tab === 'search' && (
        <section>
          <form
            onSubmit={(event) => {
              event.preventDefault()
              setBusy(true)
              void window.vrcMemory
                .memorySearch(searchQuery)
                .catch(async () => window.vrcMemory.keywordSearch(searchQuery))
                .then(setHits)
                .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)))
                .finally(() => setBusy(false))
            }}
          >
            <input
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="自然文またはキーワード"
            />
            <button type="submit" disabled={busy}>
              検索
            </button>
          </form>
          <ol className="log">
            {hits.map((hit) => (
              <li key={hit.utterance.id}>
                <time>
                  {formatTime(hit.utterance.createdAt)} {hit.worldName}
                </time>
                {hit.utterance.text}
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="publish">
        <h2>Chatbox</h2>
        <p className="hint">
          既定は下書きです。公開するまで頭上には出ません。VRChat の設定で「自分のChatboxを表示」を On、位置を
          Forward にすると自分でも読めます。
        </p>
        <textarea
          rows={3}
          value={selectedText}
          maxLength={144}
          onChange={(event) => setSelectedText(event.target.value)}
          placeholder="確認してから下書き／公開"
        />
        <p className="count">{selectedText.length}/144</p>
        <div className="row">
          <button type="button" disabled={busy} onClick={() => void runDraft()}>
            下書きで確認
          </button>
          <button type="button" className="danger" disabled={busy} onClick={() => void runPublish()}>
            公開する
          </button>
        </div>
      </section>

      <footer>
        <label>
          <input
            type="checkbox"
            checked={state.alwaysOnTop}
            onChange={(event) => void window.vrcMemory.setAlwaysOnTop(event.target.checked).then(setState)}
          />
          最前面
        </label>
        <p className="keys">
          ⌃⇧R 記録 · ⌃⇧A 聞く · ⌃⇧T ネタ · ⌃⇧D 下書き · ⌃⇧P 公開
        </p>
        <div className="row wrap">
          {sessions.slice(0, 5).map((session) => (
            <button
              key={session.id}
              type="button"
              className="ghost"
              onClick={() => {
                if (window.confirm('このセッションを削除しますか？')) {
                  void window.vrcMemory.deleteSession(session.id).then(refresh)
                }
              }}
            >
              削除 #{session.id}
            </button>
          ))}
          <button
            type="button"
            className="ghost"
            onClick={() => {
              if (window.confirm('すべての記録を削除しますか？')) {
                void window.vrcMemory.deleteAll().then(refresh)
              }
            }}
          >
            すべて削除
          </button>
        </div>
        {status && <p className="ok">{status}</p>}
        {error && <p className="err">{error}</p>}
      </footer>
    </div>
  )
}
