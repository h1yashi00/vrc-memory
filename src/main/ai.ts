import { embed, embedMany, generateText, Output, tool, stepCountIs } from 'ai'
import { z } from 'zod'
import { DEFAULT_CHAT_MODEL, DEFAULT_EMBED_MODEL } from '../shared/types'
import { clipChatbox } from '../shared/chatbox'
import { recentUtterances, searchByEmbedding } from './db'

const chatModel = process.env.VRC_MEMORY_CHAT_MODEL ?? DEFAULT_CHAT_MODEL
const embedModel = process.env.VRC_MEMORY_EMBED_MODEL ?? DEFAULT_EMBED_MODEL

function requireGatewayKey(): void {
  if (!process.env.AI_GATEWAY_API_KEY) {
    throw new Error('AI_GATEWAY_API_KEY がありません。.env に設定してください。')
  }
}

export async function embedText(text: string): Promise<number[]> {
  requireGatewayKey()
  const { embedding } = await embed({
    model: embedModel,
    value: text,
  })
  return embedding
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  requireGatewayKey()
  if (texts.length === 0) return []
  const { embeddings } = await embedMany({
    model: embedModel,
    values: texts,
  })
  return embeddings
}

export async function searchMemories(query: string) {
  const vector = await embedText(query)
  return searchByEmbedding(vector)
}

export async function askAboutMemory(question: string): Promise<{ text: string; publishable: string }> {
  requireGatewayKey()
  const { text } = await generateText({
    model: chatModel,
    stopWhen: stepCountIs(6),
    tools: {
      searchMemories: tool({
        description: '過去の自分の発話を意味検索する。質問や話題に近い断片を返す。',
        inputSchema: z.object({
          query: z.string().describe('検索したい内容'),
        }),
        execute: async ({ query }) => {
          const hits = await searchMemories(query)
          return hits.map((hit) => ({
            text: hit.utterance.text,
            when: hit.utterance.createdAt,
            world: hit.worldName,
            score: Number(hit.score.toFixed(3)),
          }))
        },
      }),
      getRecentTranscript: tool({
        description: '直近の自分の発話ログを取得する。今のセッションの文脈が必要なときに使う。',
        inputSchema: z.object({
          limit: z.number().int().min(5).max(80).optional(),
        }),
        execute: async ({ limit }) => {
          return recentUtterances(limit ?? 30).map((row) => ({
            when: row.createdAt,
            text: row.text,
          }))
        },
      }),
      suggestTopics: tool({
        description: '今の会話の流れから、頭上Chatboxに出せる短いネタを最大3つ作る。',
        inputSchema: z.object({}),
        execute: async () => suggestTopics(),
      }),
    },
    system: [
      'あなたはVRChat用の自分専用会話メモリです。',
      '記録されているのはユーザー本人の発話だけです。他人の声は入っていません。',
      '質問にはツールでログを当たってから答えてください。',
      '推測で他人の発言を捏造しないでください。',
      '公開用に短い一文が必要なら、144文字以内の日本語にしてください。',
    ].join('\n'),
    prompt: question,
  })

  return {
    text,
    publishable: clipChatbox(text),
  }
}

export async function suggestTopics(): Promise<{ topics: string[] }> {
  requireGatewayKey()
  const recent = recentUtterances(24)
  const transcript = recent.map((row) => row.text).join('\n') || '（まだ発話がありません）'
  const { output } = await generateText({
    model: chatModel,
    output: Output.object({
      schema: z.object({
        topics: z
          .array(z.string().max(144))
          .min(1)
          .max(3)
          .describe('Chatboxに出せる短い会話のネタ'),
      }),
    }),
    prompt: [
      '直近の自分の発話です。この流れで話しやすいネタを3つ、それぞれ144文字以内の日本語で出してください。',
      '質問形式か、短い一言にしてください。他人の秘密や録音内容の要約は出さないでください。',
      '',
      transcript,
    ].join('\n'),
  })
  return output ?? { topics: [] }
}
