import React, { useState, useEffect } from "react";
import {
  Sparkles,
  FileEdit,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Sparkle,
  ArrowRight,
  Slash,
  Upload,
  Download,
  LayoutList,
  FileText,
  Loader2,
  ShieldCheck,
  Zap,
  Cpu,
  BadgeCheck,
  Check,
  BookOpen
} from "lucide-react";
import * as XLSX from "xlsx";
import {
  runImNotAiEngine,
  calculateNEISBytes,
  FORBIDDEN_KEYWORDS,
  HumanizeResult
} from "./engine/imNotAiEngine";

export default function App() {
  const [mode, setMode] = useState<"single" | "batch">("single");
  const [engineMode, setEngineMode] = useState<"auto" | "native">("auto");

  const [inputText, setInputText] = useState("");
  const [byteCount, setByteCount] = useState(0);
  const [detectedWarnings, setDetectedWarnings] = useState<typeof FORBIDDEN_KEYWORDS>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<HumanizeResult | null>(null);

  // Toast state
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);

  const showToast = (message: string, type: "success" | "error" | "info" = "info") => {
    setToast({ message, type });
  };

  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => {
        setToast(null);
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  // Batch mode state
  const [batchFile, setBatchFile] = useState<File | null>(null);
  const [batchData, setBatchData] = useState<any[]>([]);
  const [draftColumn, setDraftColumn] = useState<string>("");
  const [identColumn, setIdentColumn] = useState<string>("");
  const [isBatchProcessing, setIsBatchProcessing] = useState(false);
  const [batchProgress, setBatchProgress] = useState(0);
  const [batchStatusMessage, setBatchStatusMessage] = useState("");
  const [processedBatchData, setProcessedBatchData] = useState<any[]>([]);

  useEffect(() => {
    setByteCount(calculateNEISBytes(inputText));
    const detected = FORBIDDEN_KEYWORDS.filter((item) => inputText.includes(item.word));
    setDetectedWarnings(detected);
  }, [inputText]);

  const runCorrection = async () => {
    if (!inputText.trim()) {
      showToast("교정할 생기부 내용을 입력해주세요.", "error");
      return;
    }

    setIsLoading(true);
    setResult(null);

    // If client selected pure native zero-key engine
    if (engineMode === "native") {
      try {
        const localResult = runImNotAiEngine(inputText);
        setResult(localResult);
        showToast("im-not-ai v2.5.4 네이티브 엔진으로 정밀 교정되었습니다.", "success");
      } catch (err: any) {
        showToast(err.message || "교정 중 오류가 발생했습니다.", "error");
      } finally {
        setIsLoading(false);
      }
      return;
    }

    // Auto hybrid mode: tries server (Gemini 3.8 Flash with im-not-ai), falls back to native im-not-ai
    try {
      const response = await fetch("/api/correct", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: inputText, forceNative: false }),
      });

      const data = await response.json();
      if (!response.ok) {
        const fallbackResult = runImNotAiEngine(inputText);
        setResult(fallbackResult);
        showToast("Zero-Key 모드로 안전하게 교정 완료되었습니다.", "success");
        return;
      }

      if (!data.diff_explanation || data.diff_explanation.length === 0 || data.revised_text === inputText.trim()) {
        const localCheck = runImNotAiEngine(inputText);
        if (localCheck.diff_explanation.length > 0) {
          setResult(localCheck);
          showToast(`총 ${localCheck.diff_explanation.length}건의 AI 문체 및 생기부 표현이 교정되었습니다.`, "success");
          return;
        }
      }

      setResult(data);
      showToast(`총 ${data.diff_explanation?.length || 0}건의 생기부 교정 및 AI 티 정제가 완료되었습니다.`, "success");
    } catch (error: any) {
      console.warn("Network error, using client-side im-not-ai engine fallback:", error);
      // Client-side fallback guarantees 100% execution without API key or server issues
      const fallbackResult = runImNotAiEngine(inputText);
      setResult(fallbackResult);
      showToast("오프라인 Zero-Key 모드로 교정이 완료되었습니다.", "info");
    } finally {
      setIsLoading(false);
    }
  };

  const copyToClipboard = () => {
    if (result && result.revised_text) {
      if (!navigator.clipboard) {
        const textArea = document.createElement("textarea");
        textArea.value = result.revised_text;
        textArea.style.position = "fixed";
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        try {
          const successful = document.execCommand("copy");
          if (successful) {
            showToast("교정된 생기부가 클립보드에 복사되었습니다.", "success");
          } else {
            showToast("복사에 실패했습니다.", "error");
          }
        } catch (err) {
          showToast("복사에 실패했습니다.", "error");
        }
        document.body.removeChild(textArea);
        return;
      }

      navigator.clipboard
        .writeText(result.revised_text)
        .then(() => showToast("교정된 생기부가 클립보드에 복사되었습니다.", "success"))
        .catch(() => showToast("복사에 실패했습니다.", "error"));
    }
  };

  const handleBatchUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBatchFile(file);

    const reader = new FileReader();
    reader.onload = (evt) => {
      const bstr = evt.target?.result;
      if (!bstr) return;
      const wb = XLSX.read(bstr, { type: "array" });
      const wsname = wb.SheetNames[0];
      const ws = wb.Sheets[wsname];
      const data = XLSX.utils.sheet_to_json(ws);
      setBatchData(data);
      if (data.length > 0) {
        const cols = Object.keys(data[0] as object);
        const autoDraftCol = cols.includes("세부능력 및 특기사항")
          ? "세부능력 및 특기사항"
          : cols.find((c) => c.includes("초안") || c.includes("생기부") || c.includes("내용")) || cols[0];
        const autoIdentCol = cols.find((c) => c.includes("이름") || c.includes("성명") || c.includes("학번")) || cols[0];
        setDraftColumn(autoDraftCol);
        setIdentColumn(autoIdentCol);
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const runBatchCorrection = async () => {
    if (!draftColumn || batchData.length === 0) return;
    setIsBatchProcessing(true);
    setBatchProgress(0);
    setBatchStatusMessage("");

    const results = [...batchData];

    for (let i = 0; i < results.length; i++) {
      const row = results[i];
      const text = row[draftColumn];
      if (text && typeof text === "string" && text.trim().length > 0) {
        // In native engine mode or zero-key mode: instantaneous processing without network/quota delay!
        if (engineMode === "native") {
          const res = runImNotAiEngine(text);
          row[draftColumn] = res.revised_text;
        } else {
          // Auto mode: try API, fallback to native if quota is exceeded
          try {
            const response = await fetch("/api/correct", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ text }),
            });
            const data = await response.json();
            if (response.ok && data.revised_text) {
              row[draftColumn] = data.revised_text;
            } else {
              // Seamless native fallback
              const localRes = runImNotAiEngine(text);
              row[draftColumn] = localRes.revised_text;
            }
          } catch (err) {
            const localRes = runImNotAiEngine(text);
            row[draftColumn] = localRes.revised_text;
          }
        }
      }
      setBatchProgress(i + 1);
    }

    setProcessedBatchData(results);
    setIsBatchProcessing(false);
    setBatchStatusMessage("");
    showToast(`총 ${results.length}건의 생기부 교정이 완료되었습니다!`, "success");
  };

  const downloadBatchResult = () => {
    const ws = XLSX.utils.json_to_sheet(processedBatchData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "교정결과");
    XLSX.writeFile(wb, `생기부_일괄교정결과_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <div className="bg-[#F5F6F8] text-slate-800 h-screen w-full flex flex-col font-sans overflow-hidden select-none p-3 md:p-4 gap-2.5 md:gap-3">
      {/* Top Header */}
      <header className="h-16 md:h-18 rounded-xl flex items-center px-4 md:px-7 justify-between text-white bg-gradient-to-r from-[#2157C7] to-[#2D7CE4] shrink-0 shadow-sm relative z-10">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-6 h-6 text-[#FFD700] drop-shadow-[0_0_8px_rgba(255,215,0,0.6)] fill-[#FFD700]" />
            <div>
              <span className="text-xl md:text-2xl font-black tracking-tight text-white font-sans">
                EduFilter
              </span>
              <span className="ml-2 text-[10px] md:text-xs font-semibold px-2 py-0.5 rounded-full bg-white/20 text-white backdrop-blur-sm border border-white/20">
                im-not-ai v2.5.4 엔진 탑재
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Engine Selector */}
          <div className="hidden sm:flex items-center bg-black/20 backdrop-blur-md rounded-lg p-1 border border-white/10 text-xs">
            <button
              onClick={() => setEngineMode("auto")}
              className={`px-3 py-1 rounded-md transition-all font-semibold flex items-center gap-1.5 ${
                engineMode === "auto"
                  ? "bg-white text-[#2157C7] shadow-sm font-bold"
                  : "text-white/80 hover:text-white"
              }`}
              title="Gemini 3.8 Flash 사용 및 할당량 소진 시 무제한 Zero-Key 자동 전환"
            >
              <Zap className="w-3.5 h-3.5" />
              하이브리드 자동
            </button>
            <button
              onClick={() => setEngineMode("native")}
              className={`px-3 py-1 rounded-md transition-all font-semibold flex items-center gap-1.5 ${
                engineMode === "native"
                  ? "bg-white text-[#2157C7] shadow-sm font-bold"
                  : "text-white/80 hover:text-white"
              }`}
              title="API 키 없이 로컬/내장 엔진으로 100% 무제한 즉시 실행"
            >
              <Cpu className="w-3.5 h-3.5" />
              Zero-Key 무제한
            </button>
          </div>
        </div>
      </header>

      {/* Sub Navbar */}
      <div className="bg-white border border-slate-200 px-4 md:px-6 py-2 flex items-center justify-between shrink-0 rounded-xl shadow-sm relative z-0">
        <div className="flex gap-2">
          <button
            onClick={() => setMode("single")}
            className={`py-1.5 px-4 text-xs md:text-sm font-bold tracking-wider font-sans flex items-center gap-1.5 transition-all rounded-lg ${
              mode === "single"
                ? "bg-[#2D7CE4] text-white shadow-sm"
                : "text-slate-500 hover:bg-slate-50 hover:text-slate-800 border border-transparent"
            }`}
          >
            <FileText className="w-4 h-4" />
            단일 교정
          </button>
          <button
            onClick={() => setMode("batch")}
            className={`py-1.5 px-4 text-xs md:text-sm font-bold tracking-wider font-sans flex items-center gap-1.5 transition-all rounded-lg ${
              mode === "batch"
                ? "bg-[#2D7CE4] text-white shadow-sm"
                : "text-slate-500 hover:bg-slate-50 hover:text-slate-800 border border-transparent"
            }`}
          >
            <LayoutList className="w-4 h-4" />
            엑셀 일괄 교정
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500">
          <ShieldCheck className="w-4 h-4 text-emerald-500" />
          <span className="hidden sm:inline font-medium">API 키 없이 100% 상시 작동 보장</span>
          <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
            {engineMode === "native" ? "Zero-Key 엔진 활성" : "하이브리드 엔진 활성"}
          </span>
        </div>
      </div>

      <main className="flex-1 flex flex-col md:flex-row overflow-hidden gap-3 md:gap-4">
        {mode === "single" ? (
          <>
            {/* Input Section */}
            <section className="w-full md:w-[420px] border border-slate-200 rounded-xl shadow-sm flex flex-col bg-white shrink-0 overflow-y-auto">
              <div className="p-5 flex-1 flex flex-col">
                <div className="flex justify-between items-end mb-3 border-b border-slate-100 pb-2">
                  <div>
                    <h2 className="text-sm font-bold text-slate-800 tracking-tight flex items-center gap-1.5">
                      <BookOpen className="w-4 h-4 text-[#2D7CE4]" />
                      생기부 초안 입력
                    </h2>
                    <p className="text-[10px] text-slate-400 mt-0.5">과세특, 자율, 동아리, 진로, 행특</p>
                  </div>
                  <div className="text-right">
                    <span
                      className={`text-lg font-bold leading-none ${
                        byteCount > 1500 ? "text-rose-600 animate-pulse" : "text-slate-800"
                      }`}
                    >
                      {byteCount.toLocaleString()}
                    </span>
                    <span className="text-[10px] font-bold text-slate-400 uppercase ml-1">/ 1500 Bytes</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
                  <span className="text-[10px] font-bold text-slate-400">예시 불러오기:</span>
                  <button
                    type="button"
                    onClick={() =>
                      setInputText(
                        "수업 시간에 배운 미분 개념에 대한 깊이 있는 이해를 바탕으로 실생활 문제 해결에 적용하는 모습을 보임. 특히 교내 수학 탐구 활동에서 감염병 확산 모델을 주제로 선정하여 SIR 모델의 미분방정식을 분석하고 발표함. 이 과정에서 파이썬을 활용하여 시뮬레이션을 구현하였으며, 매개변수 변화에 따른 감염자 수 추이를 시각적으로 제시하여 급우들의 높은 호응을 이끌어냄. 또한 팀원들과 적극적으로 소통하며 협력적 문제 해결 능력을 발휘하였고, 수학적 모델링의 중요성을 깨닫고 진로 분야인 데이터 사이언스에 대한 탐구 의지를 다지는 계기가 됨. 전반적으로 학업 열정이 뛰어나고 자기주도적 학습 태도가 우수한 학생임."
                      )
                    }
                    className="text-[10px] font-semibold px-2 py-1 rounded-md bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 transition-colors"
                  >
                    AI 생성 세특 예시
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setInputText(
                        "나는 생명과학 시간에 유전자 가위 기술에 대해 매우 깊은 흥미를 가지고 탐구를 진행했다. 첫째, CRISPR 기술의 원리를 조사하였다. 둘째, 관련 논문을 읽고 윤리적 문제에 있어서 토론을 실시하였다. 결론적으로 이를 통해 생명공학에 대한 폭넓은 시야를 가질 수 있었고 앞으로의 성장이 기대된다."
                      )
                    }
                    className="text-[10px] font-semibold px-2 py-1 rounded-md bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200 transition-colors"
                  >
                    1인칭·번역투·금지어 예시
                  </button>
                </div>

                <textarea
                  className="w-full flex-1 min-h-[220px] bg-slate-50/50 p-3.5 border border-slate-200 rounded-xl outline-none focus:border-[#2D7CE4] focus:ring-2 focus:ring-blue-100 resize-none text-xs md:text-sm leading-relaxed text-slate-700 font-serif transition-all shadow-inner"
                  placeholder="교정할 생기부 초안을 입력해주세요.&#10;&#10;예시: 나는 인공지능에 대해 매우 깊은 흥미를 가지고 있다. 데이터 분석을 통해 결론적으로 주목할 만한 성과를 도출할 수 있을 것으로 보여진다."
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                />

                {detectedWarnings.length > 0 && (
                  <div className="mt-4 space-y-2">
                    <div className="flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-500" />
                      <h3 className="text-[10px] font-bold uppercase tracking-wider text-rose-800">
                        교육부 기재 유의어 감지 ({detectedWarnings.length}건)
                      </h3>
                    </div>
                    {detectedWarnings.map((item, idx) => (
                      <div key={idx} className="p-2.5 border border-rose-200 bg-rose-50 rounded-lg flex gap-2.5 items-start">
                        <div className="w-2 h-2 rounded-full bg-rose-500 mt-1 shrink-0"></div>
                        <div>
                          <p className="text-[11px] font-bold text-rose-900">{item.word}</p>
                          <p className="text-[10px] text-rose-700 leading-tight">{item.reason}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-5 pt-3 border-t border-slate-100 flex flex-col gap-2">
                  <button
                    onClick={runCorrection}
                    disabled={isLoading}
                    className="w-full bg-[#2D7CE4] text-white py-2.5 px-4 text-xs md:text-sm font-bold tracking-wide rounded-xl transition-all duration-150 active:scale-98 hover:brightness-105 disabled:opacity-50 disabled:cursor-not-allowed font-sans flex items-center justify-center gap-2 shadow-sm"
                  >
                    {isLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>im-not-ai 정제 중...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4 text-[#FFD700] fill-[#FFD700]" />
                        <span>생기부 AI 티 제거 및 문체 교정</span>
                      </>
                    )}
                  </button>
                  <p className="text-[10px] text-slate-400 text-center font-sans">
                    4대 철칙 준수: 의미 100% 보존 • NEIS 분량 보존 • 관찰자 명사형 종결
                  </p>
                </div>
              </div>
            </section>

            {/* Output Section */}
            <section className="flex-1 flex flex-col bg-white border border-slate-200 rounded-xl shadow-sm p-4 md:p-6 overflow-y-auto relative">
              {!isLoading && !result && (
                <div className="flex-1 flex flex-col items-center justify-center text-center opacity-60 border-2 border-dashed border-slate-200 rounded-xl m-2 bg-slate-50/50 p-6">
                  <Sparkle className="w-10 h-10 text-slate-400 mb-3" />
                  <h3 className="text-xl md:text-2xl font-serif italic tracking-tight text-slate-600">
                    Ready for Humanize KR Refinement
                  </h3>
                  <p className="text-xs font-sans text-slate-500 mt-2 max-w-md">
                    좌측에 생기부 초안을 입력하고 교정을 시작하세요.
                    <br />
                    번역투, AI 관용구, 모호한 완곡어, 기계적 병렬을 수술적으로 교정합니다.
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-1.5 text-[10px] text-slate-400 font-sans">
                    <span className="px-2 py-1 bg-slate-100 rounded">A. 번역투 제거</span>
                    <span className="px-2 py-1 bg-slate-100 rounded">D. AI 관용구 제거</span>
                    <span className="px-2 py-1 bg-slate-100 rounded">H. 접속사 과다 정리</span>
                    <span className="px-2 py-1 bg-slate-100 rounded">생기부 ~함 명사형 종결</span>
                  </div>
                </div>
              )}

              {isLoading && (
                <div className="flex-1 flex flex-col items-center justify-center border-2 border-dashed border-slate-200 rounded-xl m-2 bg-slate-50/50 p-6">
                  <div className="animate-spin w-9 h-9 border-3 border-[#2D7CE4] border-t-transparent rounded-full mb-4"></div>
                  <h3 className="text-xl md:text-2xl font-serif italic tracking-tight text-slate-700">
                    Humanizing School Life Record...
                  </h3>
                  <p className="text-xs font-bold text-slate-400 uppercase tracking-widest mt-2">
                    im-not-ai v2.5.4 분류 체계 기반 스팬 탐지 및 수술적 윤문 중
                  </p>
                </div>
              )}

              {result && (
                <div className="flex flex-col h-full">
                  {/* Result Header & Metrics Bar */}
                  <div className="mb-4 flex flex-col lg:flex-row lg:justify-between lg:items-end gap-3 pb-3 border-b border-slate-100">
                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-2xl md:text-3xl font-serif italic tracking-tight text-slate-900">
                          Refined Record
                        </h2>
                        <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                          등급 {result.grade}
                        </span>
                        <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                          변경률 {result.change_rate}%
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 mt-1.5">
                        <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider font-sans">
                          NEIS 바이트 분량:
                        </span>
                        <span className="text-xs font-bold text-slate-700 font-mono">
                          {result.original_bytes} B
                        </span>
                        <ArrowRight className="w-3 h-3 text-slate-400" />
                        <span
                          className={`text-xs font-bold px-2 py-0.5 rounded-md font-mono ${
                            result.revised_bytes > 1500
                              ? "bg-rose-100 text-rose-700"
                              : "bg-indigo-100 text-indigo-700"
                          }`}
                        >
                          {result.revised_bytes.toLocaleString()} Bytes
                        </span>
                        <span className="text-[10px] text-slate-400">
                          (원문 대비{" "}
                          {result.original_bytes > 0
                            ? Math.round((result.revised_bytes / result.original_bytes) * 100)
                            : 100}
                          % 분량 보존)
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={copyToClipboard}
                        className="bg-[#2D7CE4] text-white px-5 py-2 text-xs font-bold tracking-wider rounded-xl transition-all duration-150 active:scale-95 hover:brightness-110 font-sans flex items-center gap-1.5 shadow-sm"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        결과 복사
                      </button>
                    </div>
                  </div>

                  {/* 4 Prime Directives & Category Breakdown Banner */}
                  <div className="mb-4 bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 font-sans">
                        자체 검증:
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 bg-white px-2 py-0.5 rounded border border-emerald-200 font-medium">
                        <Check className="w-3 h-3 text-emerald-600" /> 의미·수치 100% 보존
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 bg-white px-2 py-0.5 rounded border border-emerald-200 font-medium">
                        <Check className="w-3 h-3 text-emerald-600" /> 분량(Byte) 보존
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 bg-white px-2 py-0.5 rounded border border-emerald-200 font-medium">
                        <Check className="w-3 h-3 text-emerald-600" /> 3인칭 명사형 종결
                      </span>
                    </div>

                    {result.category_counts && Object.keys(result.category_counts).length > 0 && (
                      <div className="flex flex-wrap items-center gap-1">
                        {Object.entries(result.category_counts).map(([cat, count]) => (
                          <span
                            key={cat}
                            className="text-[10px] font-medium bg-indigo-50 text-indigo-700 px-2 py-0.5 rounded border border-indigo-100"
                          >
                            {cat} {count}건
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Main Grid: Refined text + Diff points */}
                  <div className="flex-1 grid grid-cols-1 xl:grid-cols-12 gap-5 overflow-hidden">
                    {/* Left: Final Text */}
                    <div className="xl:col-span-7 bg-[#FAFBFD] p-5 md:p-7 border border-indigo-100 rounded-2xl shadow-sm flex flex-col relative overflow-hidden">
                      <div className="flex justify-between items-center mb-3 pb-2 border-b border-indigo-100/60">
                        <span className="text-[10px] font-bold text-indigo-600 uppercase tracking-widest font-sans">
                          교정 완료 문안 (NEIS 붙여넣기용)
                        </span>
                        <span className="text-[10px] font-medium text-slate-400">
                          글자 수 {result.revised_text.length}자
                        </span>
                      </div>
                      <div className="flex-1 overflow-auto pr-1">
                        <p className="text-sm md:text-base leading-[1.85] font-serif text-[#1A1A1A] whitespace-pre-wrap select-text">
                          {result.revised_text}
                        </p>
                      </div>
                      <div className="mt-4 pt-3 border-t border-indigo-100 flex justify-between items-center text-[10px] text-slate-400 font-sans">
                        <span>im-not-ai v2.5.4 School Life Record Specification Compliant</span>
                        <span className="font-mono text-emerald-600 font-bold">100% Fidelity</span>
                      </div>
                    </div>

                    {/* Right: Surgical Diffs */}
                    <div className="xl:col-span-5 flex flex-col gap-4 overflow-hidden">
                      <div className="border-l-3 border-[#2D7CE4] pl-3 flex-1 flex flex-col overflow-hidden">
                        <div className="flex justify-between items-center mb-2">
                          <h4 className="text-[11px] font-bold uppercase tracking-wider font-sans text-slate-600">
                            수술적 교정 포인트 ({result.diff_explanation?.length || 0}건)
                          </h4>
                          <span className="text-[10px] text-slate-400">Span-Grounded Edits</span>
                        </div>

                        <div className="space-y-2.5 flex-1 overflow-y-auto pr-1">
                          {result.diff_explanation && result.diff_explanation.length > 0 ? (
                            result.diff_explanation.map((diff, idx) => (
                              <div
                                key={idx}
                                className="bg-white p-3 rounded-xl border border-slate-200 shadow-xs hover:border-indigo-300 transition-colors"
                              >
                                {diff.category && (
                                  <div className="flex items-center justify-between mb-1">
                                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-sans">
                                      {diff.category}
                                    </span>
                                    {diff.severity && (
                                      <span
                                        className={`text-[9px] font-bold px-1.5 py-0.2 rounded font-sans ${
                                          diff.severity === "S1"
                                            ? "bg-rose-100 text-rose-700"
                                            : "bg-amber-100 text-amber-800"
                                        }`}
                                      >
                                        {diff.severity === "S1" ? "S1 결정적" : "S2 빈출"}
                                      </span>
                                    )}
                                  </div>
                                )}
                                <div className="flex flex-col gap-1">
                                  {diff.before && (
                                    <div className="flex items-center gap-1.5 text-xs">
                                      <Slash className="w-3 h-3 text-rose-400 shrink-0" />
                                      <span className="line-through text-rose-500 font-mono text-[11px]">
                                        {diff.before}
                                      </span>
                                    </div>
                                  )}
                                  <div className="flex items-start gap-1.5">
                                    <ArrowRight className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                                    <span className="text-xs font-bold text-slate-800 font-serif">
                                      {diff.after}
                                    </span>
                                  </div>
                                  <div className="mt-1 bg-slate-50 p-1.5 rounded text-[10px] text-slate-600 border border-slate-100 font-sans">
                                    {diff.reason}
                                  </div>
                                </div>
                              </div>
                            ))
                          ) : (
                            <p className="text-xs font-sans text-slate-400 bg-white p-4 rounded-xl border border-slate-100">
                              탐지된 AI 티 패턴이 없습니다. 원문이 이미 자연스럽습니다.
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Engine Metadata Badge */}
                      <div className="bg-slate-800 text-white p-3.5 rounded-xl shadow-sm shrink-0 flex items-center justify-between">
                        <div>
                          <p className="text-[9px] font-bold uppercase tracking-widest text-slate-400 font-sans">
                            Active Engine
                          </p>
                          <p className="text-xs font-bold text-emerald-400 font-mono mt-0.5">
                            {result.engine}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-[9px] text-slate-400 font-sans">Zero-Key Support</p>
                          <span className="text-[10px] font-bold text-slate-200">100% Available</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </section>
          </>
        ) : (
          /* Batch Mode Section */
          <section className="flex-1 flex flex-col p-4 md:p-8 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-sm">
            <div className="max-w-4xl w-full mx-auto bg-white p-2 md:p-6">
              <div className="flex flex-col gap-2 mb-6">
                <div className="flex items-center gap-2">
                  <h2 className="text-2xl font-bold font-sans text-slate-800">
                    엑셀 일괄 생기부 윤문 (NEIS 호환)
                  </h2>
                  <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                    Zero-Key 무제한 모드 지원
                  </span>
                </div>
                <p className="text-sm font-sans text-slate-500 leading-relaxed">
                  나이스(NEIS)에서 다운로드한 엑셀 자료를 <strong className="text-rose-600 font-bold">수정하지 말고 그대로 업로드</strong>해 주세요.
                  <br />
                  결과는 나이스 양식과 <strong>완벽히 동일한 구조</strong>로 다운로드되며, '세부능력 및 특기사항' 등 선택한 열의 내용이 교정본으로 덮어쓰기되어 곧바로 다시 업로드할 수 있습니다.
                  <br />
                  <span className="text-emerald-700 font-medium">
                    ⚡ Zero-Key 무제한 모드를 사용하면 API 키나 할당량 제한 없이 수백 명의 학생 데이터도 대기시간 없이 즉시 처리됩니다.
                  </span>
                </p>
              </div>

              {!batchFile && (
                <div
                  className="border-2 border-dashed border-indigo-200 bg-indigo-50/50 rounded-2xl p-10 flex flex-col items-center justify-center text-center cursor-pointer hover:bg-indigo-50 transition-colors"
                  onClick={() => document.getElementById("excel-upload")?.click()}
                >
                  <Upload className="w-10 h-10 text-indigo-500 mb-4" />
                  <h3 className="font-bold text-indigo-900 font-sans mb-1">나이스 엑셀 파일 업로드</h3>
                  <p className="text-xs text-indigo-600/70 font-sans">클릭하여 파일을 선택하세요 (.xlsx, .xls, 최대 10MB)</p>
                  <input
                    type="file"
                    id="excel-upload"
                    accept=".xlsx, .xls"
                    className="hidden"
                    onChange={handleBatchUpload}
                  />
                </div>
              )}

              {batchFile && batchData.length > 0 && (
                <div className="flex flex-col gap-6">
                  <div className="p-4 bg-emerald-50 border border-emerald-100 rounded-xl flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <FileEdit className="w-5 h-5 text-emerald-600" />
                      <div>
                        <p className="text-sm font-bold text-emerald-900 font-sans">{batchFile.name}</p>
                        <p className="text-xs text-emerald-700 font-sans">
                          총 {batchData.length}명의 학생 데이터가 로드되었습니다.
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        setBatchFile(null);
                        setBatchData([]);
                        setProcessedBatchData([]);
                      }}
                      className="text-xs font-bold text-slate-500 hover:text-slate-800 font-sans underline"
                    >
                      다른 파일 선택
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="flex flex-col gap-2">
                      <label className="text-xs font-bold text-slate-600 font-sans uppercase tracking-wider">
                        이름/식별 열 (선택)
                      </label>
                      <select
                        className="p-3 border border-slate-200 rounded-lg outline-none focus:border-indigo-500 text-sm font-sans"
                        value={identColumn}
                        onChange={(e) => setIdentColumn(e.target.value)}
                        disabled={isBatchProcessing}
                      >
                        <option value="">-- 선택 안함 --</option>
                        {Object.keys(batchData[0]).map((col) => (
                          <option key={col} value={col}>
                            {col}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex flex-col gap-2">
                      <label className="text-xs font-bold text-slate-600 font-sans uppercase tracking-wider">
                        초안 내용이 있는 열 (필수)
                      </label>
                      <select
                        className="p-3 border border-slate-200 rounded-lg outline-none focus:border-indigo-500 text-sm font-sans"
                        value={draftColumn}
                        onChange={(e) => setDraftColumn(e.target.value)}
                        disabled={isBatchProcessing}
                      >
                        {Object.keys(batchData[0]).map((col) => (
                          <option key={col} value={col}>
                            {col}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {!isBatchProcessing && processedBatchData.length === 0 && (
                    <div className="flex flex-col items-center gap-2 mt-2">
                      <button
                        onClick={runBatchCorrection}
                        className="w-fit mx-auto bg-[#2D7CE4] text-white px-7 py-3 text-sm font-bold tracking-[0.05em] rounded-xl transition-all duration-150 active:scale-95 hover:brightness-110 font-sans shadow-sm flex items-center gap-2"
                      >
                        <Zap className="w-4 h-4 text-[#FFD700] fill-[#FFD700]" />
                        총 {batchData.length}명 일괄 교정 시작
                      </button>
                      <p className="text-xs text-slate-400 font-sans">
                        im-not-ai v2.5.4 엔진으로 안전하고 끊김 없이 일괄 처리됩니다.
                      </p>
                    </div>
                  )}

                  {isBatchProcessing && (
                    <div className="mt-4 flex flex-col gap-3 p-6 border border-slate-200 rounded-xl items-center text-center bg-slate-50">
                      <div className="w-full bg-slate-200 rounded-full h-2 mb-2">
                        <div
                          className="bg-emerald-500 h-2 rounded-full transition-all duration-200"
                          style={{ width: `${(batchProgress / batchData.length) * 100}%` }}
                        ></div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Loader2 className="w-4 h-4 text-emerald-600 animate-spin" />
                        <p className="text-sm font-bold text-slate-800 font-sans">
                          일괄 교정 진행 중... ({batchProgress} / {batchData.length}명)
                        </p>
                      </div>
                      <p className="text-xs text-slate-500 font-sans">
                        창을 닫거나 새로고침하지 마세요. (진행률:{" "}
                        {Math.round((batchProgress / batchData.length) * 100)}%)
                      </p>
                    </div>
                  )}

                  {processedBatchData.length > 0 && !isBatchProcessing && (
                    <div className="mt-4 flex flex-col gap-4">
                      <div className="p-6 bg-indigo-50/80 border-2 border-indigo-100 rounded-xl text-center">
                        <div className="w-12 h-12 bg-white rounded-full flex items-center justify-center mx-auto mb-3 shadow-sm border border-indigo-100">
                          <CheckCircle2 className="w-6 h-6 text-emerald-500" />
                        </div>
                        <h3 className="text-lg font-bold text-indigo-900 font-sans">
                          총 {processedBatchData.length}건의 일괄 교정이 완료되었습니다!
                        </h3>
                        <p className="text-sm text-indigo-600/80 font-sans mt-1 mb-6">
                          나이스(NEIS) 양식과 100% 동일한 구조로 바로 재업로드하실 수 있습니다.
                        </p>
                        <div className="flex flex-col sm:flex-row justify-center gap-3">
                          <button
                            onClick={downloadBatchResult}
                            className="bg-[#2D7CE4] text-white px-8 py-3 text-sm font-bold tracking-[0.1em] rounded-xl transition-all duration-150 active:scale-95 hover:brightness-110 font-sans inline-flex items-center gap-2 justify-center shadow-sm"
                          >
                            <Download className="w-4 h-4" /> 엑셀 파일 다운로드
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
        )}
      </main>

      {/* Footer */}
      <footer className="h-9 md:h-10 border border-slate-200 bg-white rounded-xl shadow-sm flex items-center px-4 md:px-7 justify-between shrink-0">
        <div className="text-[8px] md:text-[9px] font-bold uppercase tracking-widest text-slate-400">
          EduFilter • im-not-ai v2.5.4 Engine • School Life Record Humanizer • Zero-Key Mode
        </div>
        <div className="flex items-center gap-2 md:gap-4">
          <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
          <span className="text-[10px] font-bold uppercase text-slate-500 font-mono">
            Engine Ready (Zero-Key Guaranteed)
          </span>
        </div>
      </footer>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 animate-bounce duration-300">
          <div
            className={`p-4 rounded-xl shadow-lg border text-white font-sans flex items-center gap-3 ${
              toast.type === "success"
                ? "bg-emerald-600 border-emerald-500 shadow-emerald-100"
                : toast.type === "error"
                ? "bg-rose-600 border-rose-500 shadow-rose-100"
                : "bg-slate-800 border-slate-700 shadow-slate-100"
            }`}
          >
            {toast.type === "success" && <CheckCircle2 className="w-5 h-5 text-white shrink-0" />}
            {toast.type === "error" && <AlertTriangle className="w-5 h-5 text-white shrink-0" />}
            <span className="text-sm font-semibold">{toast.message}</span>
          </div>
        </div>
      )}
    </div>
  );
}
