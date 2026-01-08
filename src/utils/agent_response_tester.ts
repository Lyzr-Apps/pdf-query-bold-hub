/**
 * Agent Response Tester Utility
 *
 * This utility tests agent responses before UI integration.
 * Used by UI Generator to verify actual response structure and create accurate TypeScript interfaces.
 *
 * @example
 * ```typescript
 * import { testAgentResponse, getResponseSchema } from '@/utils/agent_response_tester';
 *
 * // Test an agent and get actual response structure
 * const result = await testAgentResponse({
 *   agentId: '694045743cc5fbe223af862e',
 *   testMessage: 'Calculate credits for 1000 API calls'
 * });
 *
 * if (result.success) {
 *   console.log('Response fields:', Object.keys(result.response.result));
 *   console.log('Full response:', result.response);
 * }
 * ```
 */

import parseLLMJson from '@/utils/jsonParser'

// =============================================================================
// Configuration
// =============================================================================

const LYZR_API_URL = 'https://agent-prod.studio.lyzr.ai/v3/inference/chat/'

/**
 * Get API key from environment
 * Uses Vite's import.meta.env for browser environment
 */
function getApiKey(): string {
  // Vite environment
  if (import.meta.env?.VITE_LYZR_API_KEY) {
    return import.meta.env.VITE_LYZR_API_KEY
  }
  console.warn('[AgentTester] No API key found in VITE_LYZR_API_KEY')
  return ''
}

// =============================================================================
// Types
// =============================================================================

export interface TestAgentOptions {
  /** The agent ID to test (24-char hex string) */
  agentId: string
  /** Test message to send to the agent */
  testMessage: string
  /** Optional user ID for session tracking */
  userId?: string
  /** Optional session ID */
  sessionId?: string
  /** Timeout in milliseconds (default: 30000) */
  timeout?: number
}

export interface NormalizedResponse {
  status: 'success' | 'error'
  result: Record<string, any>
  message?: string
  metadata?: {
    agent_name?: string
    timestamp?: string
    [key: string]: any
  }
}

export interface TestResult {
  /** Whether the test was successful */
  success: boolean
  /** Normalized agent response */
  response: NormalizedResponse
  /** Agent ID tested */
  agentId: string
  /** Test message used */
  testMessage: string
  /** Raw response text for debugging */
  rawResponse?: string
  /** Error message if failed */
  error?: string
  /** Response time in milliseconds */
  responseTimeMs?: number
  /** Detected response fields for UI mapping */
  detectedFields?: ResponseFieldInfo[]
}

export interface ResponseFieldInfo {
  /** Field name */
  name: string
  /** Detected type */
  type: 'string' | 'number' | 'boolean' | 'array' | 'object' | 'null' | 'unknown'
  /** Sample value (truncated for display) */
  sampleValue: string
  /** Path in response (e.g., "result.breakdown[0].amount") */
  path: string
  /** Is this field an array? */
  isArray: boolean
  /** Nested fields if object/array */
  children?: ResponseFieldInfo[]
}

// =============================================================================
// Helpers
// =============================================================================

function generateUUID(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
    const r = Math.random() * 16 | 0
    const v = c === 'x' ? r : (r & 0x3 | 0x8)
    return v.toString(16)
  })
}

/**
 * Normalize any parsed response to standard structure
 */
function normalizeResponse(parsed: any): NormalizedResponse {
  if (!parsed) {
    return { status: 'error', result: {}, message: 'Empty response from agent' }
  }

  if (typeof parsed === 'string') {
    return { status: 'success', result: { text: parsed }, message: parsed }
  }

  if (typeof parsed !== 'object') {
    return { status: 'success', result: { value: parsed }, message: String(parsed) }
  }

  // Already has expected structure
  if ('status' in parsed && 'result' in parsed) {
    return {
      status: parsed.status === 'error' ? 'error' : 'success',
      result: parsed.result || {},
      message: parsed.message,
      metadata: parsed.metadata
    }
  }

  // Has status but no result
  if ('status' in parsed) {
    const { status, message, metadata, ...rest } = parsed
    return {
      status: status === 'error' ? 'error' : 'success',
      result: Object.keys(rest).length > 0 ? rest : {},
      message,
      metadata
    }
  }

  // Has result but no status
  if ('result' in parsed) {
    return {
      status: 'success',
      result: parsed.result,
      message: parsed.message,
      metadata: parsed.metadata
    }
  }

  // Unknown structure - use whole object as result
  return { status: 'success', result: parsed }
}

/**
 * Detect field types and structure from response
 */
function detectFields(obj: any, path: string = ''): ResponseFieldInfo[] {
  const fields: ResponseFieldInfo[] = []

  if (obj === null || obj === undefined) return fields

  if (typeof obj !== 'object') return fields

  for (const [key, value] of Object.entries(obj)) {
    const currentPath = path ? `${path}.${key}` : key
    const isArray = Array.isArray(value)

    let type: ResponseFieldInfo['type'] = 'unknown'
    let sampleValue = ''
    let children: ResponseFieldInfo[] | undefined

    if (value === null) {
      type = 'null'
      sampleValue = 'null'
    } else if (isArray) {
      type = 'array'
      sampleValue = `Array(${value.length})`
      if (value.length > 0 && typeof value[0] === 'object') {
        children = detectFields(value[0], `${currentPath}[0]`)
      }
    } else if (typeof value === 'object') {
      type = 'object'
      sampleValue = '{...}'
      children = detectFields(value, currentPath)
    } else if (typeof value === 'string') {
      type = 'string'
      sampleValue = value.length > 50 ? value.substring(0, 50) + '...' : value
    } else if (typeof value === 'number') {
      type = 'number'
      sampleValue = String(value)
    } else if (typeof value === 'boolean') {
      type = 'boolean'
      sampleValue = String(value)
    }

    fields.push({
      name: key,
      type,
      sampleValue,
      path: currentPath,
      isArray,
      children
    })
  }

  return fields
}

/**
 * Generate TypeScript interface from detected fields
 */
export function generateTypeScriptInterface(
  fields: ResponseFieldInfo[],
  interfaceName: string = 'AgentResult'
): string {
  const lines: string[] = []

  function generateType(field: ResponseFieldInfo): string {
    switch (field.type) {
      case 'string': return 'string'
      case 'number': return 'number'
      case 'boolean': return 'boolean'
      case 'null': return 'null'
      case 'array':
        if (field.children && field.children.length > 0) {
          const childInterface = `{\n${field.children.map(c => `    ${c.name}: ${generateType(c)}`).join(';\n')};\n  }`
          return `Array<${childInterface}>`
        }
        return 'any[]'
      case 'object':
        if (field.children && field.children.length > 0) {
          return `{\n${field.children.map(c => `    ${c.name}: ${generateType(c)}`).join(';\n')};\n  }`
        }
        return 'Record<string, any>'
      default:
        return 'any'
    }
  }

  lines.push(`interface ${interfaceName} {`)
  for (const field of fields) {
    lines.push(`  ${field.name}: ${generateType(field)};`)
  }
  lines.push('}')

  return lines.join('\n')
}

// =============================================================================
// Main Test Function
// =============================================================================

/**
 * Test an agent and get the actual response structure
 *
 * @param options - Test configuration
 * @returns Test result with response structure and detected fields
 *
 * @example
 * ```typescript
 * const result = await testAgentResponse({
 *   agentId: '694045743cc5fbe223af862e',
 *   testMessage: 'Hello, how can you help?'
 * });
 *
 * if (result.success) {
 *   // Use detected fields to build UI
 *   console.log(result.detectedFields);
 *
 *   // Generate TypeScript interface
 *   const tsInterface = generateTypeScriptInterface(
 *     result.detectedFields || [],
 *     'MyAgentResult'
 *   );
 *   console.log(tsInterface);
 * }
 * ```
 */
export async function testAgentResponse(options: TestAgentOptions): Promise<TestResult> {
  const {
    agentId,
    testMessage,
    userId = `tester-${generateUUID()}`,
    sessionId = `test-${agentId}-${generateUUID().substring(0, 8)}`,
    timeout = 30000
  } = options

  const startTime = Date.now()
  const apiKey = getApiKey()

  if (!apiKey) {
    return {
      success: false,
      response: { status: 'error', result: {}, message: 'No API key found' },
      agentId,
      testMessage,
      error: 'VITE_LYZR_API_KEY not found in environment'
    }
  }

  if (!agentId || agentId.length !== 24) {
    return {
      success: false,
      response: { status: 'error', result: {}, message: 'Invalid agent ID' },
      agentId,
      testMessage,
      error: 'Agent ID must be a 24-character hex string'
    }
  }

  try {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), timeout)

    const response = await fetch(LYZR_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
      },
      body: JSON.stringify({
        message: testMessage,
        agent_id: agentId,
        user_id: userId,
        session_id: sessionId,
      }),
      signal: controller.signal
    })

    clearTimeout(timeoutId)

    const rawText = await response.text()
    const responseTimeMs = Date.now() - startTime

    if (response.ok) {
      // Parse with bulletproof JSON parser
      const parsed = parseLLMJson(rawText)

      // Check for parser error
      if (parsed?.success === false && parsed?.error) {
        return {
          success: false,
          response: { status: 'error', result: {}, message: parsed.error },
          agentId,
          testMessage,
          rawResponse: rawText,
          error: parsed.error,
          responseTimeMs
        }
      }

      // Normalize response
      const normalized = normalizeResponse(parsed)

      // Detect fields in result
      const detectedFields = detectFields(normalized.result, 'result')

      return {
        success: true,
        response: normalized,
        agentId,
        testMessage,
        rawResponse: rawText,
        responseTimeMs,
        detectedFields
      }
    } else {
      let errorMsg = `API returned status ${response.status}`
      try {
        const errorData = parseLLMJson(rawText) || JSON.parse(rawText)
        errorMsg = errorData?.error || errorData?.message || errorMsg
      } catch {}

      return {
        success: false,
        response: { status: 'error', result: {}, message: errorMsg },
        agentId,
        testMessage,
        rawResponse: rawText,
        error: errorMsg,
        responseTimeMs
      }
    }
  } catch (error) {
    const responseTimeMs = Date.now() - startTime
    const errorMsg = error instanceof Error ? error.message : 'Network error'

    return {
      success: false,
      response: { status: 'error', result: {}, message: errorMsg },
      agentId,
      testMessage,
      error: errorMsg,
      responseTimeMs
    }
  }
}

/**
 * Quick test to verify agent is responding
 */
export async function pingAgent(agentId: string): Promise<boolean> {
  const result = await testAgentResponse({
    agentId,
    testMessage: 'Hello',
    timeout: 10000
  })
  return result.success
}

/**
 * Get response schema summary for an agent
 */
export async function getResponseSchema(
  agentId: string,
  testMessage: string = 'Provide a sample response'
): Promise<{
  success: boolean
  fields: ResponseFieldInfo[]
  typeScriptInterface: string
  rawResponse?: string
  error?: string
}> {
  const result = await testAgentResponse({ agentId, testMessage })

  if (!result.success) {
    return {
      success: false,
      fields: [],
      typeScriptInterface: '',
      error: result.error
    }
  }

  const fields = result.detectedFields || []
  const typeScriptInterface = generateTypeScriptInterface(fields, 'AgentResult')

  return {
    success: true,
    fields,
    typeScriptInterface,
    rawResponse: result.rawResponse
  }
}

// =============================================================================
// Export for CLI usage (if running directly)
// =============================================================================

export default testAgentResponse
