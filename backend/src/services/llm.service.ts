import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { ChatOpenAI } from "@langchain/openai";
import sharp from "sharp";
import { z } from "zod";
import {
    GEMINI_API_KEY,
    GEMINI_LLM_MODEL,
    LLM_PROVIDER,
    OPENAI_API_KEY,
    OPENAI_LLM_MODEL,
} from "../config/env.js";
import { FeedbackAI, feedbackSchema } from "../dtos/feedback.dtos.js";

export interface GenerateQuestionsInput {
    role: string;
    level: string;
    techstack: string;
    type: string;
    amount: number;
}

const questionsResponseSchema = z.object({
    questions: z.array(z.string().min(1)),
});

/**
 * Returns a provider-agnostic LangChain chat model configured via `LLM_PROVIDER`.
 * Switch between "gemini" and "openai" with environment variables alone.
 */
export function getChatModel(temperature = 0.7): BaseChatModel {
    if (LLM_PROVIDER === "openai") {
        if (!OPENAI_API_KEY) {
            throw new Error("Missing OPENAI_API_KEY for LLM_PROVIDER=openai");
        }
        return new ChatOpenAI({
            apiKey: OPENAI_API_KEY,
            model: OPENAI_LLM_MODEL,
            temperature,
        });
    }

    if (!GEMINI_API_KEY) {
        throw new Error("Missing GEMINI_API_KEY for LLM_PROVIDER=gemini");
    }

    return new ChatGoogleGenerativeAI({
        apiKey: GEMINI_API_KEY,
        model: GEMINI_LLM_MODEL,
        temperature,
    });
}

export async function generateInterviewQuestions(input: GenerateQuestionsInput): Promise<string[]> {
    const { role, level, techstack, type, amount } = input;

    const structuredModel = getChatModel(0.7).withStructuredOutput(questionsResponseSchema);

    const result = await structuredModel.invoke([
        new SystemMessage(
            "You are an expert technical interviewer. Generate realistic, voice-friendly interview questions."
        ),
        new HumanMessage(`
Generate exactly ${amount} interview questions for this position.

Role: ${role}
Experience level: ${level}
Tech stack: ${techstack}
Preferred focus: ${type}

Requirements:
- Create questions that are realistic, specific, and valuable for assessing this exact role and experience level.
- Base technical questions on the listed tech stack. Mention a technology only when it is genuinely relevant to the question.
- Test practical engineering judgment, debugging, tradeoffs, architecture, performance, security, testing, deployment, and maintainability where appropriate for the stack and level.
- Adapt difficulty to the experience level:
  - Junior: fundamentals, implementation choices, debugging, and clear reasoning.
  - Mid level: production scenarios, tradeoffs, collaboration, and ownership.
  - Senior: system design, architecture, scalability, reliability, security, leadership, and technical decision making.
- For behavioural questions, use realistic situations relevant to the role and ask for concrete examples.
- Follow the requested focus. If the focus is technical, most questions must be technical. If behavioural, most must be behavioural. If balanced, use an even mix.
- Avoid generic questions such as "What is ${techstack}?" or "Tell me about yourself."
- Do not repeat topics or ask near-duplicate questions.
- Each question must be understandable when read aloud by a voice assistant.
- Do not use markdown, numbering, bullet points, slash characters, asterisks, or unnecessary symbols.`),
    ]);

    if (!result.questions || result.questions.length === 0) {
        throw new Error("LLM returned no interview questions");
    }

    return result.questions.slice(0, amount);
}

export async function generateFeedbackFromTranscript(formattedTranscript: string): Promise<FeedbackAI> {
    const structuredModel = getChatModel(0.3).withStructuredOutput(feedbackSchema);

    const result = await structuredModel.invoke([
        new SystemMessage(`
You are a professional interviewer analysing a mock interview.
Be thorough, detailed, and constructive.
Do not be lenient. Clearly identify mistakes and areas for improvement.`),
        new HumanMessage(`
Score the candidate from 0 to 100 overall (totalScore) and 1 to 10 in each provided category.
Do not add categories that are not listed.

Transcript:
${formattedTranscript}

Categories:
- Communication Skills: Clarity, articulation, and structured responses
- Technical Knowledge: Understanding of key concepts for the role
- Problem Solving: Breaking down complex problems and proposing solutions
- Cultural Fit: How well the candidate fits the company culture
- Confidence and Clarity: How confident and clear the candidate is`),
    ]);

    return feedbackSchema.parse(result);
}

function escapeXml(value: string): string {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");
}

/**
 * Fallback minimalist SVG banner if both AI raster and AI SVG generation fail.
 */
export function buildTechBannerSvg(techstack: string[]): string {
    const label = escapeXml(techstack.slice(0, 3).join(" • ") || "Technical Interview");
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 340" width="600" height="340">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#1e1b4b"/>
    </linearGradient>
  </defs>
  <rect width="600" height="340" fill="url(#bg)"/>
  <circle cx="480" cy="140" r="90" fill="#38bdf8" fill-opacity="0.14"/>
  <text x="40" y="295" fill="#f8fafc" font-family="ui-sans-serif, system-ui, sans-serif" font-size="16" font-weight="600">${label}</text>
</svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

async function compressToWebpDataUri(inputBuffer: Buffer): Promise<string> {
    const webpBuffer = await sharp(inputBuffer)
        .resize(600, 340, { fit: "cover" })
        .webp({ quality: 75 })
        .toBuffer();

    return `data:image/webp;base64,${webpBuffer.toString("base64")}`;
}

async function generateRasterCoverImage(prompt: string): Promise<Buffer> {
    if (LLM_PROVIDER === "openai") {
        const res = await fetch("https://api.openai.com/v1/images/generations", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${OPENAI_API_KEY}`,
            },
            body: JSON.stringify({
                model: "gpt-image-1",
                prompt,
                size: "1024x1024",
            }),
        });
        if (!res.ok) {
            throw new Error(`OpenAI image API failed (${res.status})`);
        }
        const json = (await res.json()) as { data?: Array<{ b64_json?: string }> };
        const b64 = json.data?.[0]?.b64_json;
        if (!b64) {
            throw new Error("OpenAI image API returned no image data");
        }
        return Buffer.from(b64, "base64");
    }

    const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite-image:generateContent?key=${GEMINI_API_KEY}`,
        {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }],
                generationConfig: {
                    responseModalities: ["IMAGE"],
                    imageConfig: { aspectRatio: "16:9" },
                },
            }),
        }
    );

    if (!res.ok) {
        throw new Error(`Gemini image API failed (${res.status})`);
    }

    const json = (await res.json()) as {
        candidates?: Array<{
            content?: { parts?: Array<{ inlineData?: { data?: string } }> };
        }>;
    };
    const b64 = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData?.data;
    if (!b64) {
        throw new Error("Gemini image API returned no image data");
    }
    return Buffer.from(b64, "base64");
}

/**
 * Generates an AI cover image/logo based on the tech stack and compresses it
 * to a small (~15-40 KB) WebP data URI for MongoDB storage.
 * Falls back to an LLM-authored SVG rendered via sharp if raster image quota is unavailable.
 */
export async function generateCoverImageBasedOnTechstack(techstack: string[]): Promise<string> {
    const stackList = techstack.join(", ");
    const prompt = `A clean, modern, minimalist developer cover illustration with stylized tech-inspired logo emblems for: ${stackList}. Dark sleek background, vibrant accent lighting, flat vector aesthetic, no text.`;

    try {
        const rawBuffer = await generateRasterCoverImage(prompt);
        return await compressToWebpDataUri(rawBuffer);
    } catch (rasterErr) {
        console.warn("Raster image model unavailable, generating AI SVG logo via LangChain:", rasterErr);
    }

    const model = getChatModel(0.8);
    const response = await model.invoke([
        new SystemMessage(
            "You are a brand & UI designer. Output ONLY valid, self-contained <svg> XML markup (width=\"600\" height=\"340\" viewBox=\"0 0 600 340\") with no markdown fences, no <script> tags, and valid XML attributes."
        ),
        new HumanMessage(
            `Design a custom, modern developer logo & abstract emblem illustration on a sleek dark background representing these technologies: ${stackList}. Use recognizable geometric logo shapes, gradients, and crisp vector paths. Do not include text.`
        ),
    ]);

    const raw =
        typeof response.content === "string"
            ? response.content
            : Array.isArray(response.content)
              ? response.content
                    .map((part) => (typeof part === "string" ? part : "text" in part ? String(part.text) : ""))
                    .join("")
              : "";

    const svg = raw
        .replace(/^```(?:svg|xml)?\s*/i, "")
        .replace(/```\s*$/i, "")
        .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
        .trim();

    if (!svg.startsWith("<svg")) {
        throw new Error("LLM returned invalid SVG cover image");
    }

    return await compressToWebpDataUri(Buffer.from(svg, "utf8"));
}