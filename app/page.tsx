'use client'
import { useState, useRef, useEffect, useCallback } from 'react'
import { marked, Renderer } from 'marked'

const renderer = new Renderer()
renderer.code = ({ text, lang }) => {
  const id = `code-${Math.random().toString(36).slice(2, 8)}`
  const langLabel = lang ? `<span class="code-lang">${lang}</span>` : ''
  return `
<div class="code-block">
  <div class="code-header">
    ${langLabel}
    <button class="copy-btn" onclick="
      navigator.clipboard.writeText(document.getElementById('${id}').innerText).then(() => {
        this.textContent = '✅ 已複製';
        setTimeout(() => this.textContent = '📋 複製', 2000);
      });
    ">📋 複製</button>
  </div>
  <pre><code id="${id}">${text.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</code></pre>
</div>`
}
marked.use({ renderer })

type Message = { role: 'user' | 'assistant'; content: string }
type Prompt = { id: string; name: string; content: string }
type Conversation = {
  id: string
  title: string
  createdAt: number
  messages: Message[]
  model: string
  promptId: string
}

const DEFAULT_PROMPTS: Prompt[] = [
  { id: '1', name: '預設助手', content: 'You are a helpful assistant.' },
  { id: '2', name: '台股分析師', content: '你是一位資深台股分析師，請分析技術面、籌碼面、基本面，最後給出買進價格、停損價格、目標價格。' },
  { id: '3', name: '程式助手', content: '你是一位全端工程師，擅長 TypeScript、React、.NET。請提供完整可執行的程式碼，並解釋重要邏輯。' },
  { id: '4', name: '英文翻譯', content: '你是專業翻譯，請將使用者輸入的中文翻譯成自然流暢的英文，或將英文翻譯成繁體中文。' },
]

const MODELS = [
  { id: 'claude-sonnet-4-6', name: 'Claude Sonnet 4.6' },
  { id: 'gpt-5.4-mini', name: 'GPT-5.4 Mini' },
]

const STORAGE_KEY = 'ai-chat-conversations'
const STORAGE_ACTIVE = 'ai-chat-active'
const STORAGE_PROMPTS = 'ai-chat-prompts'

function newConversation(model: string, promptId: string): Conversation {
  return {
    id: Date.now().toString(),
    title: '新對話',
    createdAt: Date.now(),
    messages: [],
    model,
    promptId,
  }
}

function loadConversations(): Conversation[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? JSON.parse(raw) : []
  } catch { return [] }
}

function saveConversations(convs: Conversation[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(convs))
}

function loadPrompts(): Prompt[] {
  try {
    const raw = localStorage.getItem(STORAGE_PROMPTS)
    return raw ? JSON.parse(raw) : DEFAULT_PROMPTS
  } catch { return DEFAULT_PROMPTS }
}

function savePrompts(prompts: Prompt[]) {
  localStorage.setItem(STORAGE_PROMPTS, JSON.stringify(prompts))
}

export default function Home() {
  const [step, setStep] = useState<'login' | 'code' | 'chat'>('login')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [token, setToken] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [streaming, setStreaming] = useState(false)
  const [input, setInput] = useState('')

  const [conversations, setConversations] = useState<Conversation[]>([])
  const [activeId, setActiveId] = useState<string>('')
  const [prompts, setPrompts] = useState<Prompt[]>(DEFAULT_PROMPTS)
  const [showPromptMgr, setShowPromptMgr] = useState(false)
  const [newPrompt, setNewPrompt] = useState({ name: '', content: '' })
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingTitle, setEditingTitle] = useState('')

  const bottomRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // Load from localStorage after mount
  useEffect(() => {
    const convs = loadConversations()
    const savedPrompts = loadPrompts()
    setPrompts(savedPrompts)
    if (convs.length > 0) {
      setConversations(convs)
      const savedActive = localStorage.getItem(STORAGE_ACTIVE)
      const found = convs.find(c => c.id === savedActive)
      setActiveId(found ? found.id : convs[0].id)
    } else {
      const first = newConversation(MODELS[0].id, DEFAULT_PROMPTS[0].id)
      setConversations([first])
      setActiveId(first.id)
    }
  }, [])

  useEffect(() => {
    if (conversations.length > 0) saveConversations(conversations)
  }, [conversations])

  useEffect(() => {
    if (activeId) localStorage.setItem(STORAGE_ACTIVE, activeId)
  }, [activeId])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [conversations, streaming, activeId])

  const active = conversations.find(c => c.id === activeId)

  const updateActive = useCallback((updater: (c: Conversation) => Conversation) => {
    setConversations(prev => prev.map(c => c.id === activeId ? updater(c) : c))
  }, [activeId])

  const createConversation = () => {
    const model = active?.model || MODELS[0].id
    const promptId = active?.promptId || DEFAULT_PROMPTS[0].id
    const conv = newConversation(model, promptId)
    setConversations(prev => [conv, ...prev])
    setActiveId(conv.id)
  }

  const deleteConversation = (id: string) => {
    setConversations(prev => {
      const next = prev.filter(c => c.id !== id)
      if (next.length === 0) {
        const fresh = newConversation(MODELS[0].id, DEFAULT_PROMPTS[0].id)
        setActiveId(fresh.id)
        return [fresh]
      }
      if (id === activeId) setActiveId(next[0].id)
      return next
    })
  }

  const renameConversation = (id: string, title: string) => {
    setConversations(prev => prev.map(c => c.id === id ? { ...c, title } : c))
    setEditingId(null)
  }

  const sendEmail = async () => {
    setLoading(true); setError('')
    const res = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) })
    setLoading(false)
    if (res.ok) setStep('code')
    else setError('此 email 不允許登入')
  }

  const verifyCode = async () => {
    setLoading(true); setError('')
    const res = await fetch('/api/auth', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, code }) })
    setLoading(false)
    if (res.ok) { const d = await res.json(); setToken(d.token); setStep('chat') }
    else setError('驗證碼錯誤或已過期')
  }

  const sendMessage = async () => {
    if (!input.trim() || streaming || !active) return
    const userMsg: Message = { role: 'user', content: input.trim() }
    const newMessages = [...active.messages, userMsg]

    // Auto-title from first message
    const isFirstMsg = active.messages.length === 0
    const autoTitle = isFirstMsg ? input.trim().slice(0, 30) : active.title

    updateActive(c => ({ ...c, messages: [...newMessages, { role: 'assistant', content: '' }], title: autoTitle }))
    setInput('')
    setStreaming(true)

    const prompt = prompts.find(p => p.id === active.promptId) || DEFAULT_PROMPTS[0]

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({ messages: newMessages, systemPrompt: prompt.content, model: active.model }),
      })
      if (!res.ok) { setError('AI 回覆失敗'); setStreaming(false); return }

      const reader = res.body!.getReader()
      const decoder = new TextDecoder()
      let full = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        full += decoder.decode(value)
        const snapshot = full
        setConversations(prev => prev.map(c => {
          if (c.id !== activeId) return c
          const msgs = [...c.messages]
          msgs[msgs.length - 1] = { role: 'assistant', content: snapshot }
          return { ...c, messages: msgs }
        }))
      }
    } catch { setError('連線失敗') }
    setStreaming(false)
  }

  const addPrompt = () => {
    if (!newPrompt.name || !newPrompt.content) return
    const p: Prompt = { id: Date.now().toString(), ...newPrompt }
    const next = [...prompts, p]
    setPrompts(next)
    savePrompts(next)
    setNewPrompt({ name: '', content: '' })
  }

  const deletePrompt = (id: string) => {
    if (DEFAULT_PROMPTS.find(p => p.id === id)) return
    const next = prompts.filter(p => p.id !== id)
    setPrompts(next)
    savePrompts(next)
    if (active?.promptId === id) updateActive(c => ({ ...c, promptId: DEFAULT_PROMPTS[0].id }))
  }

  if (step === 'login') return (
    <main className="min-h-screen bg-gray-950 text-white flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-gray-900 rounded-2xl p-8 shadow-xl">
        <h1 className="text-2xl font-bold mb-1">🤖 AI Chat</h1>
        <p className="text-gray-400 text-sm mb-6">輸入 email 取得驗證碼登入</p>
        <input className="w-full bg-gray-800 rounded-xl px-4 py-3 mb-3 outline-none focus:ring-2 focus:ring-blue-500"
          placeholder="your@email.com" value={email} onChange={e => setEmail(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && sendEmail()} />
        {error && <p className="text-red-400 text-sm mb-3">{error}</p>}
        <button onClick={sendEmail} disabled={loading}
          className="w-full bg-blue-600 hover:bg-blue-500 rounded-xl py-3 font-medium disabled:opacity-50">
          {loading ? '發送中...' : '發送驗證碼'}
        </button>
      </div>
    </main>
  )

  if (step === 'code') return (
    <main className="min-h-screen bg-gray-950 text-white flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-gray-900 rounded-2xl p-8 shadow-xl">
        <h1 className="text-2xl font-bold mb-1">📧 驗證碼</h1>
        <p className="text-gray-400 text-sm mb-6">驗證碼已發送至 {email}</p>
        <input className="w-full bg-gray-800 rounded-xl px-4 py-3 mb-3 text-center text-2xl tracking-widest outline-none focus:ring-2 focus:ring-blue-500"
          placeholder="000000" value={code} onChange={e => setCode(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && verifyCode()} maxLength={6} />
        {error && <p className="text-red-400 text-sm mb-3">{error}</p>}
        <button onClick={verifyCode} disabled={loading}
          className="w-full bg-blue-600 hover:bg-blue-500 rounded-xl py-3 font-medium disabled:opacity-50">
          {loading ? '驗證中...' : '登入'}
        </button>
        <button onClick={() => setStep('login')} className="w-full mt-2 text-gray-400 text-sm hover:text-white">← 重新輸入 email</button>
      </div>
    </main>
  )

  return (
    <main className="h-screen bg-gray-950 text-white flex overflow-hidden">
      {/* 側邊欄 */}
      <aside className="w-64 bg-gray-900 flex flex-col border-r border-gray-800 overflow-hidden">
        {/* 頂部 */}
        <div className="p-4 border-b border-gray-800">
          <div className="flex items-center justify-between mb-3">
            <h1 className="text-lg font-bold">🤖 AI Chat</h1>
          </div>
          <button onClick={createConversation}
            className="w-full bg-blue-600 hover:bg-blue-500 rounded-xl py-2 text-sm font-medium transition-colors">
            + 新對話
          </button>
        </div>

        {/* 對話列表 */}
        <div className="flex-1 overflow-y-auto py-2">
          {conversations.map(conv => (
            <div key={conv.id}
              className={`group mx-2 mb-1 rounded-xl px-3 py-2 cursor-pointer flex items-center gap-2 transition-colors ${conv.id === activeId ? 'bg-gray-700' : 'hover:bg-gray-800'}`}
              onClick={() => setActiveId(conv.id)}>
              {editingId === conv.id ? (
                <input
                  autoFocus
                  className="flex-1 bg-gray-600 rounded px-2 py-0.5 text-sm outline-none"
                  value={editingTitle}
                  onChange={e => setEditingTitle(e.target.value)}
                  onBlur={() => renameConversation(conv.id, editingTitle || conv.title)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') renameConversation(conv.id, editingTitle || conv.title)
                    if (e.key === 'Escape') setEditingId(null)
                  }}
                  onClick={e => e.stopPropagation()}
                />
              ) : (
                <span className="flex-1 text-sm truncate">{conv.title}</span>
              )}
              <div className="hidden group-hover:flex items-center gap-1" onClick={e => e.stopPropagation()}>
                <button
                  className="text-gray-400 hover:text-white text-xs px-1"
                  onClick={() => { setEditingId(conv.id); setEditingTitle(conv.title) }}
                  title="重新命名">✏️</button>
                <button
                  className="text-gray-400 hover:text-red-400 text-xs px-1"
                  onClick={() => deleteConversation(conv.id)}
                  title="刪除">🗑️</button>
              </div>
            </div>
          ))}
        </div>

        {/* 底部設定 */}
        <div className="p-4 border-t border-gray-800 space-y-3">
          {/* 模型選擇 */}
          <div>
            <label className="text-xs text-gray-400 mb-1 block">模型</label>
            <select value={active?.model || MODELS[0].id}
              onChange={e => updateActive(c => ({ ...c, model: e.target.value }))}
              className="w-full bg-gray-800 rounded-lg px-3 py-2 text-sm outline-none">
              {MODELS.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>

          {/* Prompt 選擇 */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs text-gray-400">Prompt</label>
              <button onClick={() => setShowPromptMgr(!showPromptMgr)} className="text-xs text-blue-400 hover:text-blue-300">管理</button>
            </div>
            <select value={active?.promptId || DEFAULT_PROMPTS[0].id}
              onChange={e => updateActive(c => ({ ...c, promptId: e.target.value }))}
              className="w-full bg-gray-800 rounded-lg px-3 py-2 text-sm outline-none">
              {prompts.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>

          {/* Prompt 管理器 */}
          {showPromptMgr && (
            <div className="border border-gray-700 rounded-xl p-3">
              <p className="text-xs text-gray-400 mb-2">新增 Prompt</p>
              <input className="w-full bg-gray-800 rounded-lg px-3 py-2 text-sm mb-2 outline-none"
                placeholder="名稱" value={newPrompt.name} onChange={e => setNewPrompt({...newPrompt, name: e.target.value})} />
              <textarea className="w-full bg-gray-800 rounded-lg px-3 py-2 text-sm mb-2 outline-none resize-none"
                placeholder="Prompt 內容" rows={3} value={newPrompt.content}
                onChange={e => setNewPrompt({...newPrompt, content: e.target.value})} />
              <button onClick={addPrompt} className="w-full bg-blue-600 hover:bg-blue-500 rounded-lg py-1.5 text-sm">新增</button>
              <div className="mt-2 space-y-1">
                {prompts.filter(p => !DEFAULT_PROMPTS.find(d => d.id === p.id)).map(p => (
                  <div key={p.id} className="flex items-center justify-between text-xs text-gray-400">
                    <span>{p.name}</span>
                    <button onClick={() => deletePrompt(p.id)} className="text-red-400 hover:text-red-300">刪除</button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <p className="text-xs text-gray-600 text-center">v1.1</p>
        </div>
      </aside>

      {/* 主聊天區 */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* 訊息列表 */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {(!active || active.messages.length === 0) && (
            <div className="flex items-center justify-center h-full text-gray-600">
              <div className="text-center">
                <div className="text-5xl mb-4">🤖</div>
                <p className="text-lg">開始對話</p>
                <p className="text-sm mt-1">目前使用：{prompts.find(p => p.id === active?.promptId)?.name || '預設助手'}</p>
              </div>
            </div>
          )}
          {active?.messages.map((m, i) => (
            <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-3xl rounded-2xl px-5 py-3 ${
                m.role === 'user' ? 'bg-blue-600 rounded-tr-sm' : 'bg-gray-800 rounded-tl-sm'
              }`}>
                {m.role === 'assistant' ? (
                  <div className="prose prose-invert prose-sm max-w-none"
                    dangerouslySetInnerHTML={{ __html: marked(m.content || '▊') as string }} />
                ) : (
                  <p className="whitespace-pre-wrap">{m.content}</p>
                )}
              </div>
            </div>
          ))}
          <div ref={bottomRef} />
        </div>

        {/* 輸入區 */}
        {error && <p className="text-red-400 text-xs px-6">{error}</p>}
        <div className="p-4 border-t border-gray-800">
          <div className="flex gap-3 items-end">
            <textarea
              ref={textareaRef}
              className="flex-1 bg-gray-800 rounded-2xl px-4 py-3 outline-none focus:ring-2 focus:ring-blue-500 resize-none text-sm"
              placeholder="輸入訊息... (Enter 發送，Shift+Enter 換行)"
              value={input}
              onChange={e => {
                setInput(e.target.value)
                e.target.style.height = 'auto'
                e.target.style.height = Math.min(e.target.scrollHeight, 200) + 'px'
              }}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage() } }}
              rows={1}
              style={{ minHeight: '44px', maxHeight: '200px' }}
            />
            <button onClick={sendMessage} disabled={streaming || !input.trim()}
              className="bg-blue-600 hover:bg-blue-500 disabled:opacity-40 rounded-2xl w-11 h-11 flex items-center justify-center text-lg transition-all active:scale-95">
              {streaming ? '⏳' : '↑'}
            </button>
          </div>
        </div>
      </div>
    </main>
  )
}
