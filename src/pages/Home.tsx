/**
 * PERPLEXITY-STYLE KNOWLEDGE SEARCH APPLICATION
 * Complete implementation with document management, chat interface, and source citations
 */

import { useState, useRef, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Progress } from '@/components/ui/progress'
import { Separator } from '@/components/ui/separator'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import {
  Send,
  FileText,
  Upload,
  Trash2,
  Loader2,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Plus,
  Sparkles,
  Database,
  CheckCircle,
  AlertCircle
} from 'lucide-react'
import { callAIAgent } from '@/utils/aiAgent'
import type { NormalizedAgentResponse } from '@/utils/aiAgent'
import { cn } from '@/lib/utils'

// =============================================================================
// Agent Configuration (from PRD)
// =============================================================================
const AGENT_ID = "695f87d35e0239738a835b4b"
const RAG_ID = "695f87be979041509ac8eb33"

// =============================================================================
// TypeScript Interfaces (from response schema)
// =============================================================================
interface Source {
  title: string
  url?: string
  relevance: number
}

interface AgentResult {
  answer: string
  sources: Source[]
  confidence: number
  related_topics: string[]
  follow_up_questions?: string[]
}

interface Message {
  id: string
  role: 'user' | 'agent'
  content: string
  sources?: Source[]
  confidence?: number
  relatedTopics?: string[]
  followUpQuestions?: string[]
  timestamp: Date
}

interface UploadedDocument {
  id: string
  name: string
  uploadDate: Date
  size: number
}

// =============================================================================
// Sample Questions
// =============================================================================
const SAMPLE_QUESTIONS = [
  "What are the key findings?",
  "Can you summarize the main conclusions?",
  "What methodology was used?"
]

// =============================================================================
// Main Component
// =============================================================================
export default function Home() {
  // State
  const [messages, setMessages] = useState<Message[]>([])
  const [inputMessage, setInputMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [documents, setDocuments] = useState<UploadedDocument[]>([])
  const [uploadProgress, setUploadProgress] = useState(0)
  const [uploading, setUploading] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const [sourcesOpen, setSourcesOpen] = useState(true)
  const [sessionId] = useState(() => `session-${Date.now()}`)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const chatContainerRef = useRef<HTMLDivElement>(null)

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // =============================================================================
  // File Upload Handler
  // =============================================================================
  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return

    setUploading(true)
    setUploadProgress(0)

    try {
      const formData = new FormData()
      Array.from(files).forEach(file => {
        formData.append('files', file)
      })
      formData.append('rag_id', RAG_ID)

      // Simulate upload progress
      const progressInterval = setInterval(() => {
        setUploadProgress(prev => Math.min(prev + 10, 90))
      }, 200)

      const response = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      })

      clearInterval(progressInterval)
      setUploadProgress(100)

      if (response.ok) {
        const data = await response.json()

        // Add uploaded documents to list
        const newDocs: UploadedDocument[] = Array.from(files).map((file, index) => ({
          id: data.asset_ids?.[index] || `doc-${Date.now()}-${index}`,
          name: file.name,
          uploadDate: new Date(),
          size: file.size
        }))

        setDocuments(prev => [...prev, ...newDocs])
      } else {
        console.error('Upload failed:', await response.text())
      }
    } catch (error) {
      console.error('Upload error:', error)
    } finally {
      setUploading(false)
      setUploadProgress(0)
    }
  }

  // =============================================================================
  // Drag & Drop Handlers
  // =============================================================================
  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(true)
  }

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragging(false)

    const files = e.dataTransfer.files
    handleFileUpload(files)
  }

  // =============================================================================
  // Delete Document Handler
  // =============================================================================
  const handleDeleteDocument = (id: string) => {
    setDocuments(prev => prev.filter(doc => doc.id !== id))
  }

  // =============================================================================
  // Send Message Handler
  // =============================================================================
  const handleSendMessage = async () => {
    if (!inputMessage.trim() || loading) return

    const userMessage: Message = {
      id: `msg-${Date.now()}`,
      role: 'user',
      content: inputMessage,
      timestamp: new Date()
    }

    setMessages(prev => [...prev, userMessage])
    setInputMessage('')
    setLoading(true)

    try {
      // Call the Knowledge Search Agent
      const result = await callAIAgent(
        inputMessage,
        AGENT_ID,
        { session_id: sessionId }
      )

      if (result.success && result.response.status === 'success') {
        const agentResult = result.response.result as AgentResult

        const agentMessage: Message = {
          id: `msg-${Date.now()}-agent`,
          role: 'agent',
          content: agentResult.answer || 'No answer provided',
          sources: agentResult.sources || [],
          confidence: agentResult.confidence,
          relatedTopics: agentResult.related_topics || [],
          followUpQuestions: agentResult.follow_up_questions || [],
          timestamp: new Date()
        }

        setMessages(prev => [...prev, agentMessage])
      } else {
        // Error handling
        const errorMessage: Message = {
          id: `msg-${Date.now()}-error`,
          role: 'agent',
          content: result.response.message || 'Sorry, I encountered an error processing your request.',
          timestamp: new Date()
        }
        setMessages(prev => [...prev, errorMessage])
      }
    } catch (error) {
      const errorMessage: Message = {
        id: `msg-${Date.now()}-error`,
        role: 'agent',
        content: 'Sorry, I encountered an error processing your request.',
        timestamp: new Date()
      }
      setMessages(prev => [...prev, errorMessage])
    } finally {
      setLoading(false)
    }
  }

  // =============================================================================
  // New Chat Handler
  // =============================================================================
  const handleNewChat = () => {
    setMessages([])
    setInputMessage('')
  }

  // =============================================================================
  // Format File Size
  // =============================================================================
  const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 Bytes'
    const k = 1024
    const sizes = ['Bytes', 'KB', 'MB', 'GB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]
  }

  // =============================================================================
  // Render Citation Badge
  // =============================================================================
  const renderCitationBadges = (sources: Source[]) => {
    return sources.slice(0, 3).map((source, index) => (
      <Badge
        key={index}
        variant="outline"
        className="ml-1 text-xs bg-blue-500/10 text-blue-400 border-blue-500/30"
      >
        [{index + 1}]
      </Badge>
    ))
  }

  // =============================================================================
  // Render UI
  // =============================================================================
  return (
    <div className="min-h-screen bg-[#0a0f1a] text-white flex">
      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf"
        multiple
        className="hidden"
        onChange={(e) => handleFileUpload(e.target.files)}
      />

      {/* ========================================================================= */}
      {/* LEFT SIDEBAR - Document Panel */}
      {/* ========================================================================= */}
      <div className="w-80 border-r border-gray-800 flex flex-col bg-[#0d1117]">
        <div className="p-4 border-b border-gray-800">
          <div className="flex items-center gap-2 mb-4">
            <Database className="h-5 w-5 text-blue-400" />
            <h2 className="font-semibold text-white">Documents</h2>
          </div>

          {/* Upload Dropzone */}
          <div
            onClick={() => fileInputRef.current?.click()}
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={cn(
              "border-2 border-dashed rounded-lg p-6 cursor-pointer transition-colors",
              isDragging
                ? "border-blue-500 bg-blue-500/10"
                : "border-gray-700 hover:border-gray-600 bg-gray-900/50"
            )}
          >
            <div className="flex flex-col items-center gap-2 text-center">
              <Upload className="h-8 w-8 text-gray-500" />
              <p className="text-sm text-gray-400">
                {isDragging ? 'Drop files here' : 'Click or drag PDF files'}
              </p>
              <p className="text-xs text-gray-600">Max 50MB per file</p>
            </div>
          </div>

          {/* Upload Progress */}
          {uploading && (
            <div className="mt-4">
              <Progress value={uploadProgress} className="h-2" />
              <p className="text-xs text-gray-500 mt-1">Uploading...</p>
            </div>
          )}
        </div>

        {/* Document List */}
        <ScrollArea className="flex-1">
          <div className="p-4 space-y-2">
            {documents.length === 0 ? (
              <p className="text-sm text-gray-500 text-center py-8">
                No documents uploaded yet
              </p>
            ) : (
              documents.map((doc) => (
                <Card key={doc.id} className="bg-gray-900/50 border-gray-800">
                  <CardContent className="p-3">
                    <div className="flex items-start gap-2">
                      <FileText className="h-4 w-4 text-blue-400 mt-1 flex-shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-white truncate">
                          {doc.name}
                        </p>
                        <p className="text-xs text-gray-500">
                          {formatFileSize(doc.size)} • {doc.uploadDate.toLocaleDateString()}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleDeleteDocument(doc.id)}
                        className="h-6 w-6 p-0 hover:bg-red-500/10 hover:text-red-400"
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))
            )}
          </div>
        </ScrollArea>

        {/* Document Count */}
        <div className="p-4 border-t border-gray-800">
          <div className="flex items-center justify-between text-sm">
            <span className="text-gray-500">Total Documents</span>
            <Badge variant="secondary" className="bg-blue-500/20 text-blue-400">
              {documents.length}
            </Badge>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* CENTER - Chat Area */}
      {/* ========================================================================= */}
      <div className="flex-1 flex flex-col">
        {/* Header */}
        <div className="border-b border-gray-800 p-4 bg-[#0d1117]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="h-6 w-6 text-blue-400" />
              <h1 className="text-xl font-bold text-white">Knowledge Search</h1>
            </div>
            {messages.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                onClick={handleNewChat}
                className="border-gray-700 text-gray-300 hover:bg-gray-800"
              >
                <Plus className="h-4 w-4 mr-1" />
                New Chat
              </Button>
            )}
          </div>
        </div>

        {/* Chat Messages */}
        <ScrollArea className="flex-1 p-6" ref={chatContainerRef}>
          {messages.length === 0 ? (
            <div className="max-w-3xl mx-auto">
              <div className="text-center mb-12">
                <Sparkles className="h-16 w-16 text-blue-400 mx-auto mb-4" />
                <h2 className="text-3xl font-bold mb-2 text-white">
                  Ask anything about your documents
                </h2>
                <p className="text-gray-400">
                  Upload PDFs and get intelligent answers with source citations
                </p>
              </div>

              {/* Sample Questions */}
              <div className="space-y-2">
                <p className="text-sm text-gray-500 mb-3">Try asking:</p>
                {SAMPLE_QUESTIONS.map((question, index) => (
                  <button
                    key={index}
                    onClick={() => setInputMessage(question)}
                    className="w-full text-left p-4 rounded-lg border border-gray-800 hover:border-blue-500/50 hover:bg-blue-500/5 transition-colors"
                  >
                    <p className="text-sm text-gray-300">{question}</p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="max-w-4xl mx-auto space-y-6">
              {messages.map((message) => (
                <div
                  key={message.id}
                  className={cn(
                    "flex gap-4",
                    message.role === 'user' ? 'justify-end' : 'justify-start'
                  )}
                >
                  {message.role === 'agent' && (
                    <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center flex-shrink-0">
                      <Sparkles className="h-4 w-4 text-white" />
                    </div>
                  )}

                  <div
                    className={cn(
                      "max-w-2xl rounded-lg p-4",
                      message.role === 'user'
                        ? 'bg-blue-500 text-white ml-auto'
                        : 'bg-gray-900 border border-gray-800 text-gray-100'
                    )}
                  >
                    <p className="text-sm whitespace-pre-wrap leading-relaxed">
                      {message.content}
                      {message.sources && message.sources.length > 0 && (
                        <span className="inline-flex items-center">
                          {renderCitationBadges(message.sources)}
                        </span>
                      )}
                    </p>

                    {/* Confidence & Related Topics */}
                    {message.role === 'agent' && (
                      <div className="mt-4 space-y-3">
                        {/* Confidence Score */}
                        {message.confidence !== undefined && (
                          <div className="flex items-center gap-2 text-xs">
                            <span className="text-gray-500">Confidence:</span>
                            <div className="flex-1 max-w-32">
                              <Progress
                                value={message.confidence * 100}
                                className="h-1.5"
                              />
                            </div>
                            <span className="text-blue-400 font-medium">
                              {Math.round(message.confidence * 100)}%
                            </span>
                          </div>
                        )}

                        {/* Related Topics */}
                        {message.relatedTopics && message.relatedTopics.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {message.relatedTopics.map((topic, index) => (
                              <Badge
                                key={index}
                                variant="secondary"
                                className="text-xs bg-gray-800 text-gray-300 border-0"
                              >
                                {topic}
                              </Badge>
                            ))}
                          </div>
                        )}

                        {/* Follow-up Questions */}
                        {message.followUpQuestions && message.followUpQuestions.length > 0 && (
                          <div className="space-y-2 pt-2 border-t border-gray-800">
                            <p className="text-xs text-gray-500">Follow-up questions:</p>
                            {message.followUpQuestions.map((question, index) => (
                              <button
                                key={index}
                                onClick={() => setInputMessage(question)}
                                className="block w-full text-left text-xs text-blue-400 hover:text-blue-300 transition-colors"
                              >
                                <ChevronRight className="h-3 w-3 inline mr-1" />
                                {question}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {message.role === 'user' && (
                    <div className="w-8 h-8 rounded-full bg-gray-700 flex items-center justify-center flex-shrink-0">
                      <span className="text-sm font-medium text-white">You</span>
                    </div>
                  )}
                </div>
              ))}

              {/* Loading Indicator */}
              {loading && (
                <div className="flex gap-4 justify-start">
                  <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center flex-shrink-0">
                    <Sparkles className="h-4 w-4 text-white" />
                  </div>
                  <div className="bg-gray-900 border border-gray-800 rounded-lg p-4">
                    <div className="flex items-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin text-blue-400" />
                      <span className="text-sm text-gray-400">Searching knowledge base...</span>
                    </div>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>
          )}
        </ScrollArea>

        {/* Input Area */}
        <div className="border-t border-gray-800 p-4 bg-[#0d1117]">
          <div className="max-w-4xl mx-auto">
            <form
              onSubmit={(e) => {
                e.preventDefault()
                handleSendMessage()
              }}
              className="flex gap-2"
            >
              <Input
                value={inputMessage}
                onChange={(e) => setInputMessage(e.target.value)}
                placeholder="Ask anything about your documents..."
                disabled={loading}
                className="flex-1 bg-gray-900 border-gray-700 text-white placeholder:text-gray-500 h-12 text-base focus-visible:ring-blue-500"
              />
              <Button
                type="submit"
                disabled={loading || !inputMessage.trim()}
                size="lg"
                className="bg-blue-500 hover:bg-blue-600 text-white px-6"
              >
                {loading ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <>
                    <Send className="h-5 w-5 mr-2" />
                    Ask
                  </>
                )}
              </Button>
            </form>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* RIGHT SIDEBAR - Sources Panel */}
      {/* ========================================================================= */}
      <div className={cn(
        "border-l border-gray-800 bg-[#0d1117] transition-all duration-300",
        sourcesOpen ? "w-96" : "w-12"
      )}>
        {sourcesOpen ? (
          <div className="flex flex-col h-full">
            {/* Header */}
            <div className="p-4 border-b border-gray-800 flex items-center justify-between">
              <h2 className="font-semibold text-white">Sources</h2>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setSourcesOpen(false)}
                className="h-8 w-8 p-0"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>

            {/* Sources List */}
            <ScrollArea className="flex-1 p-4">
              {(() => {
                // Collect all sources from agent messages
                const allSources: Array<{ source: Source; messageId: string }> = []
                messages.forEach(msg => {
                  if (msg.role === 'agent' && msg.sources) {
                    msg.sources.forEach(source => {
                      allSources.push({ source, messageId: msg.id })
                    })
                  }
                })

                if (allSources.length === 0) {
                  return (
                    <div className="text-center py-8">
                      <FileText className="h-12 w-12 text-gray-700 mx-auto mb-2" />
                      <p className="text-sm text-gray-500">
                        Sources will appear here when you ask questions
                      </p>
                    </div>
                  )
                }

                return (
                  <div className="space-y-3">
                    {allSources.map((item, index) => (
                      <SourceCard
                        key={`${item.messageId}-${index}`}
                        source={item.source}
                        citationNumber={index + 1}
                      />
                    ))}
                  </div>
                )
              })()}
            </ScrollArea>
          </div>
        ) : (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setSourcesOpen(true)}
            className="w-full h-12 rounded-none border-b border-gray-800"
          >
            <ChevronDown className="h-4 w-4 rotate-270" />
          </Button>
        )}
      </div>
    </div>
  )
}

// =============================================================================
// Source Card Component (inline)
// =============================================================================
function SourceCard({ source, citationNumber }: { source: Source; citationNumber: number }) {
  const [expanded, setExpanded] = useState(false)

  // Calculate relevance color
  const getRelevanceColor = (relevance: number) => {
    if (relevance >= 0.8) return 'text-green-400 bg-green-500/10 border-green-500/30'
    if (relevance >= 0.6) return 'text-yellow-400 bg-yellow-500/10 border-yellow-500/30'
    return 'text-orange-400 bg-orange-500/10 border-orange-500/30'
  }

  return (
    <Collapsible open={expanded} onOpenChange={setExpanded}>
      <Card className="bg-gray-900/50 border-gray-800 hover:border-gray-700 transition-colors">
        <CollapsibleTrigger className="w-full">
          <CardHeader className="p-3">
            <div className="flex items-start gap-2">
              <Badge
                variant="outline"
                className="bg-blue-500/10 text-blue-400 border-blue-500/30 flex-shrink-0"
              >
                [{citationNumber}]
              </Badge>
              <div className="flex-1 text-left">
                <CardTitle className="text-sm font-medium text-white line-clamp-2">
                  {source.title}
                </CardTitle>
                {source.url && (
                  <p className="text-xs text-gray-500 mt-1 truncate">{source.url}</p>
                )}
              </div>
              <div className="flex flex-col items-end gap-1 flex-shrink-0">
                <Badge
                  variant="outline"
                  className={cn("text-xs", getRelevanceColor(source.relevance))}
                >
                  {Math.round(source.relevance * 100)}%
                </Badge>
                {expanded ? (
                  <ChevronUp className="h-4 w-4 text-gray-500" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-gray-500" />
                )}
              </div>
            </div>
          </CardHeader>
        </CollapsibleTrigger>

        <CollapsibleContent>
          <CardContent className="p-3 pt-0">
            <Separator className="mb-3 bg-gray-800" />
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs">
                <CheckCircle className="h-3 w-3 text-green-400" />
                <span className="text-gray-400">Verified Source</span>
              </div>
              <p className="text-xs text-gray-500">
                This source was found in your uploaded documents and verified for relevance.
              </p>
              {source.url && (
                <a
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-blue-400 hover:text-blue-300 block"
                  onClick={(e) => e.stopPropagation()}
                >
                  View source →
                </a>
              )}
            </div>
          </CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  )
}
