'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import { callAIAgent, extractText } from '@/lib/aiAgent'
import { FiHash, FiSend, FiUsers, FiSearch, FiMessageSquare, FiInfo, FiRefreshCw, FiAlertCircle, FiLoader } from 'react-icons/fi'

// ============================================================
// Types
// ============================================================

interface SlackChannel {
  id: string
  name: string
  topic: string
  member_count: number
}

interface SlackMessage {
  user: string
  text: string
  timestamp: string
  avatar?: string
  isOptimistic?: boolean
  error?: string
}

interface SendConfirmation {
  success: boolean
  channel: string
  message_text: string
}

// ============================================================
// Constants
// ============================================================

const AGENT_ID = '699d9085fac5cb3053a89be4'

const THEME_VARS = {
  '--background': '0 0% 100%',
  '--foreground': '222 47% 11%',
  '--card': '0 0% 98%',
  '--card-foreground': '222 47% 11%',
  '--primary': '222 47% 11%',
  '--primary-foreground': '210 40% 98%',
  '--secondary': '210 40% 96%',
  '--secondary-foreground': '222 47% 11%',
  '--accent': '210 40% 92%',
  '--accent-foreground': '222 47% 11%',
  '--muted': '210 40% 94%',
  '--muted-foreground': '215 16% 47%',
  '--border': '214 32% 91%',
  '--input': '214 32% 85%',
  '--destructive': '0 84% 60%',
  '--sidebar-bg': '210 40% 97%',
  '--sidebar-border': '214 32% 91%',
  '--radius': '0.875rem',
} as React.CSSProperties

// ============================================================
// Sample Data
// ============================================================

const SAMPLE_CHANNELS: SlackChannel[] = [
  { id: 'C001', name: 'general', topic: 'Company-wide announcements and work-based matters', member_count: 142 },
  { id: 'C002', name: 'engineering', topic: 'Engineering team discussions and code reviews', member_count: 38 },
  { id: 'C003', name: 'design', topic: 'Design critiques, assets, and UI/UX discussions', member_count: 22 },
  { id: 'C004', name: 'product', topic: 'Product roadmap, feature requests, and sprint planning', member_count: 31 },
  { id: 'C005', name: 'random', topic: 'Non-work banter and water cooler conversation', member_count: 128 },
  { id: 'C006', name: 'marketing', topic: 'Campaigns, content strategy, and brand guidelines', member_count: 19 },
]

const SAMPLE_MESSAGES: SlackMessage[] = [
  { user: 'Sarah Chen', text: 'Hey team! Just pushed the latest build to staging. Can everyone take a look?', timestamp: '10:32 AM', avatar: '' },
  { user: 'Sarah Chen', text: 'The new dashboard layout should be much cleaner now.', timestamp: '10:33 AM', avatar: '' },
  { user: 'Marcus Johnson', text: 'Nice work Sarah! The navigation feels much more intuitive. One small thing though - the sidebar toggle animation seems a bit janky on mobile.', timestamp: '10:45 AM', avatar: '' },
  { user: 'Elena Rodriguez', text: 'I agree with Marcus on the mobile issue. Also, could we add a loading skeleton for the charts? They pop in a bit abruptly right now.', timestamp: '11:02 AM', avatar: '' },
  { user: 'Sarah Chen', text: 'Good catches! I will fix both of those. The skeleton components are already built, just need to wire them up.', timestamp: '11:15 AM', avatar: '' },
]

// ============================================================
// Helper: Parse agent response
// ============================================================

function parseAgentResponse(result: any): { type?: string; channels?: SlackChannel[]; messages?: SlackMessage[]; confirmation?: SendConfirmation; text?: string } {
  try {
    const data = result?.response?.result
    if (!data) {
      const fallbackText = extractText(result?.response ?? {})
      return { text: fallbackText || '' }
    }

    // If data is a string, try parsing as JSON
    let parsed = data
    if (typeof data === 'string') {
      try {
        parsed = JSON.parse(data)
      } catch {
        return { text: data }
      }
    }

    // Extract fields from parsed object
    const responseType = parsed?.type ?? ''
    const channels = Array.isArray(parsed?.channels) ? parsed.channels : undefined
    const messages = Array.isArray(parsed?.messages) ? parsed.messages : undefined
    const confirmation = parsed?.confirmation ?? undefined

    // If it's a result wrapper, check nested
    if (parsed?.result) {
      const nested = typeof parsed.result === 'string' ? (() => { try { return JSON.parse(parsed.result) } catch { return null } })() : parsed.result
      if (nested) {
        return {
          type: nested?.type ?? responseType,
          channels: Array.isArray(nested?.channels) ? nested.channels : channels,
          messages: Array.isArray(nested?.messages) ? nested.messages : messages,
          confirmation: nested?.confirmation ?? confirmation,
        }
      }
    }

    return { type: responseType, channels, messages, confirmation }
  } catch {
    return { text: '' }
  }
}

// ============================================================
// Helper: Get initials from name
// ============================================================

function getInitials(name: string): string {
  if (!name) return '?'
  const parts = name.trim().split(/\s+/)
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase()
  return name.slice(0, 2).toUpperCase()
}

// ============================================================
// Helper: Avatar color from name
// ============================================================

function getAvatarColor(name: string): string {
  const colors = [
    'bg-blue-500', 'bg-emerald-500', 'bg-violet-500', 'bg-amber-500',
    'bg-rose-500', 'bg-cyan-500', 'bg-indigo-500', 'bg-teal-500',
  ]
  let hash = 0
  for (let i = 0; i < (name?.length ?? 0); i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash)
  }
  return colors[Math.abs(hash) % colors.length]
}

// ============================================================
// Markdown renderer
// ============================================================

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold">{part}</strong>
    ) : (
      part
    )
  )
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-1">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### ')) return <h4 key={i} className="font-semibold text-sm mt-2 mb-1">{line.slice(4)}</h4>
        if (line.startsWith('## ')) return <h3 key={i} className="font-semibold text-base mt-2 mb-1">{line.slice(3)}</h3>
        if (line.startsWith('# ')) return <h2 key={i} className="font-bold text-lg mt-3 mb-1">{line.slice(2)}</h2>
        if (line.startsWith('- ') || line.startsWith('* ')) return <li key={i} className="ml-4 list-disc text-sm">{formatInline(line.slice(2))}</li>
        if (/^\d+\.\s/.test(line)) return <li key={i} className="ml-4 list-decimal text-sm">{formatInline(line.replace(/^\d+\.\s/, ''))}</li>
        if (!line.trim()) return <div key={i} className="h-1" />
        return <p key={i} className="text-sm">{formatInline(line)}</p>
      })}
    </div>
  )
}

// ============================================================
// Skeleton Components
// ============================================================

function ChannelSkeleton() {
  const widths = ['70%', '85%', '60%', '75%', '90%', '65%']
  return (
    <div className="space-y-1 px-3">
      {widths.map((w, i) => (
        <div key={i} className="flex items-center gap-2 px-3 py-2.5 rounded-xl animate-pulse">
          <div className="w-4 h-4 rounded bg-gray-200" />
          <div className="h-4 rounded bg-gray-200" style={{ width: w }} />
        </div>
      ))}
    </div>
  )
}

function MessageSkeleton() {
  const msgWidths = [
    { main: '80%', extra: '55%' },
    { main: '65%', extra: null },
    { main: '90%', extra: '40%' },
    { main: '70%', extra: null },
  ]
  return (
    <div className="space-y-6 p-6">
      {msgWidths.map((w, i) => (
        <div key={i} className="flex gap-3 animate-pulse">
          <div className="w-9 h-9 rounded-full bg-gray-200 shrink-0" />
          <div className="flex-1 space-y-2">
            <div className="flex gap-2 items-center">
              <div className="h-4 w-24 rounded bg-gray-200" />
              <div className="h-3 w-16 rounded bg-gray-100" />
            </div>
            <div className="h-4 rounded bg-gray-100" style={{ width: w.main }} />
            {w.extra && <div className="h-4 rounded bg-gray-100" style={{ width: w.extra }} />}
          </div>
        </div>
      ))}
    </div>
  )
}

// ============================================================
// Error Boundary
// ============================================================

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center" style={{ background: 'hsl(0 0% 100%)', color: 'hsl(222 47% 11%)' }}>
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-sm mb-4" style={{ color: 'hsl(215 16% 47%)' }}>{this.state.error}</p>
            <button
              onClick={() => this.setState({ hasError: false, error: '' })}
              className="px-4 py-2 rounded-xl text-sm font-medium"
              style={{ background: 'hsl(222 47% 11%)', color: 'hsl(210 40% 98%)' }}
            >
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ============================================================
// Main Page Component
// ============================================================

export default function Page() {
  // Session
  const [sessionId] = useState(() => {
    if (typeof window !== 'undefined') {
      return crypto.randomUUID()
    }
    return 'session-fallback'
  })

  // Channels
  const [channels, setChannels] = useState<SlackChannel[]>([])
  const [selectedChannel, setSelectedChannel] = useState<SlackChannel | null>(null)
  const [channelsLoading, setChannelsLoading] = useState(false)
  const [channelsError, setChannelsError] = useState<string | null>(null)
  const [channelSearch, setChannelSearch] = useState('')

  // Messages
  const [messages, setMessages] = useState<SlackMessage[]>([])
  const [messagesLoading, setMessagesLoading] = useState(false)
  const [messagesError, setMessagesError] = useState<string | null>(null)

  // Compose
  const [messageInput, setMessageInput] = useState('')
  const [sending, setSending] = useState(false)

  // Details panel
  const [showDetails, setShowDetails] = useState(true)

  // Sample data toggle
  const [useSampleData, setUseSampleData] = useState(false)

  // Active agent tracking
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)

  // Refs
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // Scroll to bottom of messages
  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [])

  useEffect(() => {
    scrollToBottom()
  }, [messages, scrollToBottom])

  // --------------------------------------------------------
  // Load Channels
  // --------------------------------------------------------

  const loadChannels = useCallback(async () => {
    if (useSampleData) {
      setChannels(SAMPLE_CHANNELS)
      return
    }
    setChannelsLoading(true)
    setChannelsError(null)
    setActiveAgentId(AGENT_ID)
    try {
      const result = await callAIAgent('List all available Slack channels', AGENT_ID, { session_id: sessionId })
      setActiveAgentId(null)
      if (result.success) {
        const parsed = parseAgentResponse(result)
        if (Array.isArray(parsed?.channels) && parsed.channels.length > 0) {
          setChannels(parsed.channels)
        } else {
          setChannelsError('No channels found. The agent may not have returned channel data.')
        }
      } else {
        setChannelsError(result.error ?? 'Failed to load channels')
      }
    } catch (err) {
      setActiveAgentId(null)
      setChannelsError(err instanceof Error ? err.message : 'Failed to load channels')
    } finally {
      setChannelsLoading(false)
      setActiveAgentId(null)
    }
  }, [useSampleData, sessionId])

  // Load channels on mount
  useEffect(() => {
    loadChannels()
  }, [loadChannels])

  // --------------------------------------------------------
  // Load Channel History
  // --------------------------------------------------------

  const loadHistory = useCallback(async (channel: SlackChannel) => {
    if (useSampleData) {
      setMessages(SAMPLE_MESSAGES)
      return
    }
    setMessagesLoading(true)
    setMessagesError(null)
    setMessages([])
    setActiveAgentId(AGENT_ID)
    try {
      const result = await callAIAgent(
        `Fetch conversation history for channel ${channel.id} (${channel.name})`,
        AGENT_ID,
        { session_id: sessionId }
      )
      setActiveAgentId(null)
      if (result.success) {
        const parsed = parseAgentResponse(result)
        if (Array.isArray(parsed?.messages)) {
          setMessages(parsed.messages)
        } else {
          // Agent may have returned text instead of structured messages
          setMessages([])
        }
      } else {
        setMessagesError(result.error ?? 'Failed to load messages')
      }
    } catch (err) {
      setActiveAgentId(null)
      setMessagesError(err instanceof Error ? err.message : 'Failed to load messages')
    } finally {
      setMessagesLoading(false)
      setActiveAgentId(null)
    }
  }, [useSampleData, sessionId])

  // --------------------------------------------------------
  // Select Channel
  // --------------------------------------------------------

  const handleSelectChannel = useCallback((channel: SlackChannel) => {
    setSelectedChannel(channel)
    setMessages([])
    setMessagesError(null)
    setMessageInput('')
    loadHistory(channel)
  }, [loadHistory])

  // --------------------------------------------------------
  // Send Message
  // --------------------------------------------------------

  const handleSendMessage = useCallback(async () => {
    if (!messageInput.trim() || !selectedChannel || sending) return

    const text = messageInput.trim()
    setMessageInput('')
    setSending(true)

    // Optimistic UI
    const optimisticMsg: SlackMessage = {
      user: 'You',
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      isOptimistic: true,
    }
    setMessages(prev => [...prev, optimisticMsg])

    if (useSampleData) {
      // In sample mode, just confirm after a brief delay
      setSending(false)
      setMessages(prev =>
        prev.map(m => m === optimisticMsg ? { ...m, isOptimistic: false } : m)
      )
      return
    }

    setActiveAgentId(AGENT_ID)
    try {
      const result = await callAIAgent(
        `Send a message to Slack channel ${selectedChannel.id} (${selectedChannel.name}): ${text}`,
        AGENT_ID,
        { session_id: sessionId }
      )
      setActiveAgentId(null)
      if (result.success) {
        const parsed = parseAgentResponse(result)
        if (parsed?.confirmation?.success === false) {
          // Mark as failed
          setMessages(prev =>
            prev.map(m => m === optimisticMsg ? { ...m, isOptimistic: false, error: 'Message could not be delivered' } : m)
          )
        } else {
          // Confirm
          setMessages(prev =>
            prev.map(m => m === optimisticMsg ? { ...m, isOptimistic: false } : m)
          )
        }
      } else {
        setMessages(prev =>
          prev.map(m => m === optimisticMsg ? { ...m, isOptimistic: false, error: result.error ?? 'Failed to send' } : m)
        )
      }
    } catch (err) {
      setActiveAgentId(null)
      setMessages(prev =>
        prev.map(m => m === optimisticMsg ? { ...m, isOptimistic: false, error: err instanceof Error ? err.message : 'Send failed' } : m)
      )
    } finally {
      setSending(false)
      setActiveAgentId(null)
    }
  }, [messageInput, selectedChannel, sending, useSampleData, sessionId])

  // Key press handler
  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSendMessage()
    }
  }, [handleSendMessage])

  // Filtered channels
  const filteredChannels = channels.filter(ch =>
    ch.name?.toLowerCase().includes(channelSearch.toLowerCase())
  )

  // Should group consecutive messages from same user
  const shouldGroup = (msg: SlackMessage, prevMsg: SlackMessage | undefined): boolean => {
    if (!prevMsg) return false
    return msg.user === prevMsg.user
  }

  return (
    <ErrorBoundary>
      <div
        style={{
          ...THEME_VARS,
          background: 'linear-gradient(135deg, hsl(210 20% 97%) 0%, hsl(220 25% 95%) 35%, hsl(200 20% 96%) 70%, hsl(230 15% 97%) 100%)',
          letterSpacing: '-0.01em',
          lineHeight: '1.55',
        } as React.CSSProperties}
        className="min-h-screen h-screen flex flex-col font-sans"
      >
        {/* ====== HEADER ====== */}
        <header
          className="h-14 shrink-0 flex items-center justify-between px-5 border-b"
          style={{
            borderColor: 'hsl(214 32% 91%)',
            background: 'hsla(0 0% 100% / 0.75)',
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
          }}
        >
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: 'hsl(222 47% 11%)' }}>
              <FiMessageSquare className="w-4 h-4" style={{ color: 'hsl(210 40% 98%)' }} />
            </div>
            <h1 className="text-lg font-semibold tracking-tight" style={{ color: 'hsl(222 47% 11%)' }}>TeamChat</h1>
          </div>

          <div className="flex items-center gap-1.5">
            {selectedChannel && (
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl" style={{ background: 'hsl(210 40% 96%)' }}>
                <FiHash className="w-3.5 h-3.5" style={{ color: 'hsl(215 16% 47%)' }} />
                <span className="text-sm font-medium" style={{ color: 'hsl(222 47% 11%)' }}>{selectedChannel.name}</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            {/* Sample Data Toggle */}
            <div className="flex items-center gap-2">
              <span className="text-xs font-medium" style={{ color: 'hsl(215 16% 47%)' }}>Sample Data</span>
              <button
                onClick={() => setUseSampleData(prev => !prev)}
                className="relative w-10 h-5 rounded-full transition-colors duration-200 focus:outline-none"
                style={{
                  background: useSampleData ? 'hsl(222 47% 11%)' : 'hsl(214 32% 85%)',
                }}
                aria-label="Toggle sample data"
              >
                <span
                  className="absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform duration-200"
                  style={{ transform: useSampleData ? 'translateX(20px)' : 'translateX(0px)' }}
                />
              </button>
            </div>

            {/* Details toggle */}
            {selectedChannel && (
              <button
                onClick={() => setShowDetails(prev => !prev)}
                className="p-2 rounded-xl transition-all duration-200 hover:scale-105"
                style={{
                  background: showDetails ? 'hsl(222 47% 11%)' : 'hsl(210 40% 96%)',
                  color: showDetails ? 'hsl(210 40% 98%)' : 'hsl(222 47% 11%)',
                }}
                aria-label="Toggle channel details"
              >
                <FiInfo className="w-4 h-4" />
              </button>
            )}
          </div>
        </header>

        {/* ====== MAIN CONTENT ====== */}
        <div className="flex flex-1 overflow-hidden">

          {/* ====== LEFT SIDEBAR: CHANNELS ====== */}
          <aside
            className="w-64 shrink-0 flex flex-col border-r overflow-hidden"
            style={{
              borderColor: 'hsl(214 32% 91%)',
              background: 'hsla(210 40% 97% / 0.75)',
              backdropFilter: 'blur(16px)',
              WebkitBackdropFilter: 'blur(16px)',
            }}
          >
            {/* Sidebar Header */}
            <div className="p-3 space-y-2">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'hsl(215 16% 47%)' }}>Channels</h2>
                <button
                  onClick={loadChannels}
                  disabled={channelsLoading}
                  className="p-1 rounded-lg transition-all duration-200 hover:scale-105"
                  style={{ color: 'hsl(215 16% 47%)' }}
                  aria-label="Refresh channels"
                >
                  <FiRefreshCw className={`w-3.5 h-3.5 ${channelsLoading ? 'animate-spin' : ''}`} />
                </button>
              </div>
              {/* Search */}
              <div className="relative">
                <FiSearch className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5" style={{ color: 'hsl(215 16% 47%)' }} />
                <input
                  type="text"
                  placeholder="Search channels..."
                  value={channelSearch}
                  onChange={(e) => setChannelSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 rounded-xl text-sm border focus:outline-none focus:ring-2 transition-all duration-200"
                  style={{
                    borderColor: 'hsl(214 32% 91%)',
                    background: 'hsl(0 0% 100%)',
                    color: 'hsl(222 47% 11%)',
                    '--tw-ring-color': 'hsl(222 47% 30%)',
                  } as React.CSSProperties}
                />
              </div>
            </div>

            {/* Channel List */}
            <div className="flex-1 overflow-y-auto px-2 pb-3">
              {channelsLoading ? (
                <ChannelSkeleton />
              ) : channelsError ? (
                <div className="px-3 py-4 text-center">
                  <FiAlertCircle className="w-8 h-8 mx-auto mb-2" style={{ color: 'hsl(0 84% 60%)' }} />
                  <p className="text-xs mb-2" style={{ color: 'hsl(0 84% 60%)' }}>{channelsError}</p>
                  <button
                    onClick={loadChannels}
                    className="text-xs font-medium px-3 py-1.5 rounded-lg transition-all duration-200 hover:scale-105"
                    style={{ background: 'hsl(210 40% 96%)', color: 'hsl(222 47% 11%)' }}
                  >
                    Retry
                  </button>
                </div>
              ) : filteredChannels.length === 0 ? (
                <div className="px-3 py-8 text-center">
                  <FiHash className="w-8 h-8 mx-auto mb-2" style={{ color: 'hsl(214 32% 85%)' }} />
                  <p className="text-xs" style={{ color: 'hsl(215 16% 47%)' }}>
                    {channelSearch ? 'No channels match your search' : 'No channels available'}
                  </p>
                </div>
              ) : (
                <div className="space-y-0.5">
                  {filteredChannels.map((channel) => {
                    const isActive = selectedChannel?.id === channel.id
                    return (
                      <button
                        key={channel.id}
                        onClick={() => handleSelectChannel(channel)}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-left transition-all duration-200 group"
                        style={{
                          background: isActive ? 'hsl(222 47% 11%)' : 'transparent',
                          color: isActive ? 'hsl(210 40% 98%)' : 'hsl(222 47% 11%)',
                        }}
                        onMouseEnter={(e) => {
                          if (!isActive) (e.currentTarget as HTMLElement).style.background = 'hsl(210 40% 92%)'
                        }}
                        onMouseLeave={(e) => {
                          if (!isActive) (e.currentTarget as HTMLElement).style.background = 'transparent'
                        }}
                      >
                        <FiHash className="w-4 h-4 shrink-0" style={{ opacity: isActive ? 1 : 0.5 }} />
                        <span className="text-sm font-medium truncate">{channel.name ?? 'unnamed'}</span>
                        {(channel.member_count ?? 0) > 0 && (
                          <span
                            className="ml-auto text-xs shrink-0"
                            style={{ color: isActive ? 'hsla(210 40% 98% / 0.6)' : 'hsl(215 16% 47%)' }}
                          >
                            {channel.member_count}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Agent Info */}
            <div className="p-3 border-t" style={{ borderColor: 'hsl(214 32% 91%)' }}>
              <div className="flex items-center gap-2 px-1">
                <div className="relative">
                  <div className="w-2 h-2 rounded-full" style={{ background: activeAgentId ? 'hsl(142 71% 45%)' : 'hsl(214 32% 85%)' }} />
                  {activeAgentId && (
                    <div className="absolute inset-0 w-2 h-2 rounded-full animate-ping" style={{ background: 'hsl(142 71% 45%)' }} />
                  )}
                </div>
                <span className="text-xs truncate" style={{ color: 'hsl(215 16% 47%)' }}>
                  Team Chat Agent {activeAgentId ? '(active)' : ''}
                </span>
              </div>
            </div>
          </aside>

          {/* ====== CENTER PANEL: MESSAGES ====== */}
          <main className="flex-1 flex flex-col overflow-hidden min-w-0">
            {selectedChannel ? (
              <>
                {/* Message Feed */}
                <div className="flex-1 overflow-y-auto">
                  {messagesLoading ? (
                    <MessageSkeleton />
                  ) : messagesError ? (
                    <div className="flex flex-col items-center justify-center h-full">
                      <FiAlertCircle className="w-10 h-10 mb-3" style={{ color: 'hsl(0 84% 60%)' }} />
                      <p className="text-sm mb-1 font-medium" style={{ color: 'hsl(222 47% 11%)' }}>Could not load messages</p>
                      <p className="text-xs mb-3" style={{ color: 'hsl(215 16% 47%)' }}>{messagesError}</p>
                      <button
                        onClick={() => loadHistory(selectedChannel)}
                        className="text-xs font-medium px-4 py-2 rounded-xl transition-all duration-200 hover:scale-105"
                        style={{ background: 'hsl(222 47% 11%)', color: 'hsl(210 40% 98%)' }}
                      >
                        Retry
                      </button>
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-full">
                      <div className="w-16 h-16 rounded-2xl flex items-center justify-center mb-4" style={{ background: 'hsl(210 40% 96%)' }}>
                        <FiMessageSquare className="w-7 h-7" style={{ color: 'hsl(215 16% 47%)' }} />
                      </div>
                      <p className="text-sm font-medium mb-1" style={{ color: 'hsl(222 47% 11%)' }}>No messages yet</p>
                      <p className="text-xs" style={{ color: 'hsl(215 16% 47%)' }}>Start the conversation!</p>
                    </div>
                  ) : (
                    <div className="p-6 space-y-1">
                      {messages.map((msg, idx) => {
                        const grouped = shouldGroup(msg, messages[idx - 1])
                        return (
                          <div
                            key={idx}
                            className={`flex gap-3 ${grouped ? 'mt-0.5' : 'mt-4'} ${msg.isOptimistic ? 'opacity-60' : ''}`}
                            style={{ marginTop: idx === 0 ? 0 : undefined }}
                          >
                            {/* Avatar */}
                            {grouped ? (
                              <div className="w-9 shrink-0" />
                            ) : (
                              <div
                                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 text-white text-xs font-semibold ${getAvatarColor(msg.user ?? '')}`}
                              >
                                {getInitials(msg.user ?? '')}
                              </div>
                            )}

                            <div className="flex-1 min-w-0">
                              {!grouped && (
                                <div className="flex items-baseline gap-2 mb-0.5">
                                  <span className="text-sm font-semibold" style={{ color: 'hsl(222 47% 11%)' }}>
                                    {msg.user ?? 'Unknown'}
                                  </span>
                                  <span className="text-xs" style={{ color: 'hsl(215 16% 47%)' }}>
                                    {msg.timestamp ?? ''}
                                  </span>
                                </div>
                              )}
                              <div className="text-sm" style={{ color: 'hsl(222 47% 18%)' }}>
                                {(msg.text?.includes('**') || msg.text?.includes('# ') || msg.text?.includes('\n'))
                                  ? renderMarkdown(msg.text ?? '')
                                  : (msg.text ?? '')}
                              </div>
                              {msg.error && (
                                <div className="flex items-center gap-1.5 mt-1.5">
                                  <FiAlertCircle className="w-3 h-3" style={{ color: 'hsl(0 84% 60%)' }} />
                                  <span className="text-xs" style={{ color: 'hsl(0 84% 60%)' }}>{msg.error}</span>
                                  <button
                                    onClick={handleSendMessage}
                                    className="text-xs underline ml-1"
                                    style={{ color: 'hsl(0 84% 60%)' }}
                                  >
                                    Retry
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        )
                      })}
                      <div ref={messagesEndRef} />
                    </div>
                  )}
                </div>

                {/* ====== MESSAGE INPUT BAR ====== */}
                <div className="shrink-0 p-4 border-t" style={{ borderColor: 'hsl(214 32% 91%)' }}>
                  <div
                    className="flex items-center gap-2 px-4 py-2 rounded-2xl border transition-all duration-200 focus-within:ring-2"
                    style={{
                      borderColor: 'hsl(214 32% 91%)',
                      background: 'hsl(0 0% 100%)',
                      '--tw-ring-color': 'hsl(222 47% 30%)',
                    } as React.CSSProperties}
                  >
                    <input
                      ref={inputRef}
                      type="text"
                      placeholder={`Message #${selectedChannel.name ?? 'channel'}...`}
                      value={messageInput}
                      onChange={(e) => setMessageInput(e.target.value)}
                      onKeyDown={handleKeyDown}
                      disabled={sending}
                      className="flex-1 text-sm bg-transparent border-none outline-none placeholder:text-gray-400"
                      style={{ color: 'hsl(222 47% 11%)' }}
                    />
                    <button
                      onClick={handleSendMessage}
                      disabled={!messageInput.trim() || sending}
                      className="p-2 rounded-xl transition-all duration-200 hover:scale-105 disabled:opacity-40 disabled:hover:scale-100"
                      style={{
                        background: messageInput.trim() ? 'hsl(222 47% 11%)' : 'hsl(210 40% 96%)',
                        color: messageInput.trim() ? 'hsl(210 40% 98%)' : 'hsl(215 16% 47%)',
                      }}
                      aria-label="Send message"
                    >
                      {sending ? (
                        <FiLoader className="w-4 h-4 animate-spin" />
                      ) : (
                        <FiSend className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </>
            ) : (
              /* No channel selected */
              <div className="flex flex-col items-center justify-center h-full px-6">
                <div
                  className="w-20 h-20 rounded-3xl flex items-center justify-center mb-6"
                  style={{
                    background: 'hsla(210 40% 96% / 0.9)',
                    backdropFilter: 'blur(16px)',
                  }}
                >
                  <FiMessageSquare className="w-9 h-9" style={{ color: 'hsl(215 16% 47%)' }} />
                </div>
                <h2 className="text-xl font-semibold mb-2" style={{ color: 'hsl(222 47% 11%)' }}>Welcome to TeamChat</h2>
                <p className="text-sm text-center max-w-xs" style={{ color: 'hsl(215 16% 47%)' }}>
                  Select a channel from the sidebar to view conversations and send messages to your Slack workspace.
                </p>
              </div>
            )}
          </main>

          {/* ====== RIGHT PANEL: CHANNEL DETAILS ====== */}
          {selectedChannel && showDetails && (
            <aside
              className="w-72 shrink-0 border-l overflow-y-auto"
              style={{
                borderColor: 'hsl(214 32% 91%)',
                background: 'hsla(0 0% 100% / 0.75)',
                backdropFilter: 'blur(16px)',
                WebkitBackdropFilter: 'blur(16px)',
              }}
            >
              <div className="p-5 space-y-6">
                {/* Channel Name */}
                <div>
                  <div className="flex items-center gap-2 mb-3">
                    <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: 'hsl(210 40% 96%)' }}>
                      <FiHash className="w-5 h-5" style={{ color: 'hsl(222 47% 11%)' }} />
                    </div>
                    <div>
                      <h3 className="text-base font-semibold" style={{ color: 'hsl(222 47% 11%)' }}>
                        {selectedChannel.name ?? 'unnamed'}
                      </h3>
                      <span className="text-xs" style={{ color: 'hsl(215 16% 47%)' }}>Channel</span>
                    </div>
                  </div>
                </div>

                {/* Topic */}
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider mb-2" style={{ color: 'hsl(215 16% 47%)' }}>Topic</h4>
                  <div
                    className="p-3 rounded-xl text-sm"
                    style={{
                      background: 'hsl(210 40% 96%)',
                      color: 'hsl(222 47% 18%)',
                    }}
                  >
                    {selectedChannel.topic || 'No topic set'}
                  </div>
                </div>

                {/* Members */}
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider mb-2" style={{ color: 'hsl(215 16% 47%)' }}>Members</h4>
                  <div className="flex items-center gap-2">
                    <div className="p-2 rounded-xl" style={{ background: 'hsl(210 40% 96%)' }}>
                      <FiUsers className="w-4 h-4" style={{ color: 'hsl(222 47% 11%)' }} />
                    </div>
                    <span className="text-sm font-medium" style={{ color: 'hsl(222 47% 11%)' }}>
                      {selectedChannel.member_count ?? 0} members
                    </span>
                  </div>
                </div>

                {/* Channel ID */}
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider mb-2" style={{ color: 'hsl(215 16% 47%)' }}>Channel ID</h4>
                  <code
                    className="text-xs px-2 py-1 rounded-lg font-mono"
                    style={{
                      background: 'hsl(210 40% 96%)',
                      color: 'hsl(215 16% 47%)',
                    }}
                  >
                    {selectedChannel.id ?? ''}
                  </code>
                </div>

                {/* Actions */}
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider mb-2" style={{ color: 'hsl(215 16% 47%)' }}>Actions</h4>
                  <button
                    onClick={() => loadHistory(selectedChannel)}
                    disabled={messagesLoading}
                    className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 hover:scale-[1.02]"
                    style={{
                      background: 'hsl(210 40% 96%)',
                      color: 'hsl(222 47% 11%)',
                    }}
                  >
                    <FiRefreshCw className={`w-3.5 h-3.5 ${messagesLoading ? 'animate-spin' : ''}`} />
                    Refresh Messages
                  </button>
                </div>
              </div>
            </aside>
          )}
        </div>
      </div>
    </ErrorBoundary>
  )
}
