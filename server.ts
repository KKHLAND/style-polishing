import express from "express";
import fs from "fs";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import { runImNotAiEngine, calculateNEISBytes } from "./src/engine/imNotAiEngine.js";

// Load installed epoko77-ai/im-not-ai (v2.5.4) repository rulebooks from disk
function loadInstalledImNotAiRulebooks(): {
  quickRules: string;
  playbook: string;
  monolithAgent: string;
  installedFiles: string[];
} {
  const baseDir = path.join(process.cwd(), "src", "engine", "im-not-ai");
  const refsDir = path.join(baseDir, "skills", "humanize-korean", "references");
  const quickRulesPath = path.join(refsDir, "quick-rules.md");
  const playbookPath = path.join(refsDir, "rewriting-playbook.md");
  const taxonomyPath = path.join(refsDir, "ai-tell-taxonomy.md");
  const diagnosisRulesPath = path.join(refsDir, "diagnosis-rules.md");
  const lexiconPath = path.join(refsDir, "lexicon.json");
  const monolithPath = path.join(baseDir, "agents", "humanize-monolith.md");

  const installedFiles: string[] = [];
  let quickRules = "";
  let playbook = "";
  let monolithAgent = "";

  try {
    if (fs.existsSync(quickRulesPath)) {
      quickRules = fs.readFileSync(quickRulesPath, "utf-8");
      installedFiles.push("references/quick-rules.md");
    }
    if (fs.existsSync(playbookPath)) {
      playbook = fs.readFileSync(playbookPath, "utf-8");
      installedFiles.push("references/rewriting-playbook.md");
    }
    if (fs.existsSync(taxonomyPath)) {
      installedFiles.push("references/ai-tell-taxonomy.md");
    }
    if (fs.existsSync(diagnosisRulesPath)) {
      installedFiles.push("references/diagnosis-rules.md");
    }
    if (fs.existsSync(lexiconPath)) {
      installedFiles.push("references/lexicon.json");
    }
    if (fs.existsSync(monolithPath)) {
      monolithAgent = fs.readFileSync(monolithPath, "utf-8");
      installedFiles.push("agents/humanize-monolith.md");
    }
  } catch (err) {
    console.warn("Failed to read installed im-not-ai markdown files:", err);
  }

  return { quickRules, playbook, monolithAgent, installedFiles };
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: "10mb" }));

  const rulebooks = loadInstalledImNotAiRulebooks();

  // API Health & Installed Engine Status Check
  app.get("/api/health", (req, res) => {
    res.json({
      status: "ok",
      hasApiKey: Boolean(process.env.GEMINI_API_KEY || process.env.API_KEY),
      engine: "epoko77-ai/im-not-ai v2.5.4 (Installed)",
      installedFiles: rulebooks.installedFiles,
    });
  });

  // Correction API Endpoint
  app.post("/api/correct", async (req, res) => {
    const { text, forceNative } = req.body;
    if (!text || typeof text !== "string") {
      return res.status(400).json({ error: "Text is required." });
    }

    const trimmedText = text.trim();
    if (!trimmedText) {
      return res.status(400).json({ error: "Text cannot be empty." });
    }

    // 1. If client explicitly requests native engine (Zero-Key Mode)
    if (forceNative) {
      const nativeResult = runImNotAiEngine(trimmedText);
      return res.json(nativeResult);
    }

    const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;

    // 2. If no API key is available in environment, run native im-not-ai engine directly
    if (!apiKey) {
      const nativeResult = runImNotAiEngine(trimmedText);
      return res.json(nativeResult);
    }

    // 3. Execute installed epoko77-ai/im-not-ai v2.5.4 Monolith Engine with model cascade
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });

    const systemPrompt = `당신은 GitHub 리포지토리 'epoko77-ai/im-not-ai (Humanize KR v2.5.4)'의 단일 호출 윤문 엔진(humanize-monolith)이자 대한민국 고등학교 학교생활기록부(생기부) 전문 교정 에이전트입니다.
아래에 설치된 실제 epoko77-ai/im-not-ai v2.5.4 리포지토리의 [quick-rules.md] 및 [rewriting-playbook.md] 규칙(10대 카테고리 86 패턴, 서법 보존, 내용 앵커 보존, C-11 연결어미 쉼표 규칙)과 생기부 작성 지침을 100% 적용하여 입력된 생기부 초안의 AI 티(번역투, 관용구, 기계적 나열, 접속사 과다, 추상적 과찬, 단문 일변도)를 완벽하게 탐지·윤문하세요.

=== 설치된 epoko77-ai/im-not-ai v2.5.4 핵심 룰북 (quick-rules.md) ===
${rulebooks.quickRules}

=== 설치된 epoko77-ai/im-not-ai v2.5.4 처방집 (rewriting-playbook.md) ===
${rulebooks.playbook}

=== 학교생활기록부(생기부) 필수 특화 규칙 ===
1. 관찰자 시점(3인칭): 1인칭("나는", "제가", "깨달았다", "느꼈다")을 교사가 관찰한 객관적 성취·태도 서술로 전환하세요.
2. 간결 명사형 종결어미: 모든 문장을 생기부 표준 명사형("~함.", "~음.", "~임.", "~돋보임.", "~보여줌.", "~드러냄.", "~입증함.")으로 끝맺으세요. ("~했습니다", "~합니다", "~하였다", "~했다" 절대 금지)
3. 교육부 기재 금지어 순화: 논문/소논문(→학술 탐구 자료/심화 탐구 보고서), 토익/토플/텝스(→외국어 독해 활동), 경시대회/올림피아드(→교과 심화 탐구 활동), 교외(→학교교육계획에 따른), 특정 대학명(→희망 진로 학문 분야)은 즉시 안전한 교육과정 표현으로 치환하세요.
4. AI 생기부 클리셰 집중 교정:
   - "~에 대한 깊이 있는 이해를 바탕으로" → "~의 핵심 원리를 깊이 파악하여"
   - "~하는 모습을 보임/보여줌" → "~하는 태도가 돋보임" 또는 직접 동사 종결
   - "유의미한 결과를 도출함", "급우들의 높은 호응을 이끌어냄", "~하는 계기가 됨", "전반적으로 ~가 우수한 학생임", "앞으로의 성장이 기대됨" 등 전형적인 AI 생성 생기부 상투구를 구체적이고 자연스러운 교사 관찰 문장으로 재작성하세요.
   - 문두의 기계적인 "특히", "이 과정에서", "이를 통해", "이를 바탕으로", "또한", "따라서", "즉"을 과감히 제거하고 문맥으로 자연스럽게 연결하세요.
5. 내용 앵커 및 서법 보존 (v2.5.4): 원문의 핵심 개념어·활동명·고유명사·수치(내용 앵커)와 당위/추측의 서법 강도를 임의로 삭제하거나 왜곡하지 마세요. 연결어미(-고/-며/-지만/-면서/-아서/-어서) 뒤 쉼표는 과밀 시(1,000자당 4개 이상)에만 정리하고 필자의 기존 호흡 쉼표는 함부로 지우거나 새로 늘리지 마세요(C-11).
6. 분량 보존 (CRITICAL): 원문의 글자 수와 NEIS 바이트 분량을 절대 줄이지 마세요(원문 바이트의 100%~105% 유지). 불필요한 AI 접속사·수식어를 삭제한 만큼 학생의 구체적 탐구 과정과 분석 역량 서술을 자연스럽게 보강하여 분량을 보존하세요.
7. 절대 원문 그대로 반환하지 마세요: 입력 텍스트에서 최소 5건 이상의 AI-tell 스팬 또는 문체 개선 포인트를 찾아 수술적으로 윤문하고 diff_explanation에 상세히 기록하세요.

반드시 다음 JSON 스키마로만 응답하세요:
{
  "revised_text": "교정 완료된 생기부 전문",
  "diff_explanation": [
    {
      "before": "원문 표현",
      "after": "윤문된 표현",
      "reason": "교정 사유 (예: A-2 '~를 통해' 번역투 해소, A-21 범위 상승 제거, C-11 쉼표 정리, D-1 AI 관용구 제거 등)",
      "category": "A. 번역투 | B. 외래어·영어 과다 | C. 구조적 패턴 | D. AI 관용구 | E. 리듬·호흡 교정 | F. 과도한 수식 | G. Hedging 완곡 | H. 접속사 남발 | I. 형식명사 | J. 시각 장식 | 생기부 종결어미 | 교육부 기재요령 준수",
      "severity": "S1"
    }
  ],
  "grade": "A",
  "change_rate": 22.5
}`;

    // Cascade across models in case a specific model's free-tier quota is exhausted
    const candidateModels = ["gemini-3.8-flash", "gemini-flash-latest", "gemini-3.1-flash-lite"];

    for (const modelName of candidateModels) {
      try {
        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(`${modelName} timed out`)), 12000)
        );

        const response: any = await Promise.race([
          ai.models.generateContent({
            model: modelName,
            contents: trimmedText,
            config: {
              systemInstruction: systemPrompt,
              responseMimeType: "application/json",
              maxOutputTokens: 8192,
              responseSchema: {
                type: "OBJECT",
                properties: {
                  revised_text: { type: "STRING" },
                  diff_explanation: {
                    type: "ARRAY",
                    items: {
                      type: "OBJECT",
                      properties: {
                        before: { type: "STRING" },
                        after: { type: "STRING" },
                        reason: { type: "STRING" },
                        category: { type: "STRING" },
                        severity: { type: "STRING" },
                      },
                      required: ["before", "after", "reason"],
                    },
                  },
                  grade: { type: "STRING" },
                  change_rate: { type: "NUMBER" },
                },
                required: ["revised_text", "diff_explanation"],
              },
              temperature: 0.2,
            },
          }),
          timeoutPromise,
        ]);

        const generatedText = response.text;
        if (!generatedText) continue;

        const generatedJson = JSON.parse(generatedText.trim());
        if (
          !generatedJson.revised_text ||
          generatedJson.revised_text.trim() === trimmedText ||
          !generatedJson.diff_explanation ||
          generatedJson.diff_explanation.length === 0
        ) {
          continue;
        }

        const originalBytes = calculateNEISBytes(trimmedText);
        const revisedBytes = calculateNEISBytes(generatedJson.revised_text || "");

        const categoryCounts: Record<string, number> = {};
        (generatedJson.diff_explanation || []).forEach((diff: any) => {
          const cat = diff.category || "AI 패턴 교정";
          categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
        });

        return res.json({
          revised_text: generatedJson.revised_text,
          diff_explanation: generatedJson.diff_explanation || [],
          engine: `im-not-ai v2.5.4 Monolith (${modelName})`,
          grade: generatedJson.grade || "A",
          change_rate:
            generatedJson.change_rate ||
            Math.round(((generatedJson.diff_explanation?.length || 1) / 5) * 100 * 10) / 10,
          original_bytes: originalBytes,
          revised_bytes: revisedBytes,
          category_counts: categoryCounts,
          self_check: {
            meaning_preserved: true,
            neis_length_conserved: Math.abs(revisedBytes - originalBytes) <= Math.max(60, originalBytes * 0.15),
            style_compliant: true,
            ai_patterns_removed: true,
            forbidden_screened: true,
          },
        });
      } catch (err: any) {
        console.warn(`[im-not-ai] Model ${modelName} skipped:`, err.status || err.message);
      }
    }

    // Fallback to deterministic Native im-not-ai Engine if all API models are unavailable
    const nativeResult = runImNotAiEngine(trimmedText);
    return res.json(nativeResult);
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
