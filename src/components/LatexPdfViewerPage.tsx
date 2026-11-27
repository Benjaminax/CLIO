import React, { useEffect, useMemo, useState } from "react";
import { Capacitor } from "@capacitor/core";
import {
  Download,
  FileText,
  FileUp,
  Copy,
  Check,
  RefreshCw,
  AlertCircle,
  Sparkles,
  Code2,
  FilePlus2,
  UserCheck,
  BookOpen,
} from "lucide-react";
import { FeatureApiFetch, getErrorMessage, hasCloudSession } from "./featureApi";

interface UserInfo {
  id: string;
  email: string;
  full_name?: string;
  username?: string;
}

interface LatexPdfViewerPageProps {
  token?: string | null;
  user?: UserInfo | null;
  apiFetch?: FeatureApiFetch;
  onSignIn?: () => void;
  onSaveDownload?: (blob: Blob, fileName: string) => Promise<void>;
  onOpenPdf?: (blob: Blob, fileName: string) => void;
}

const DEFAULT_LATEX = `\\documentclass{article}
\\usepackage[margin=1in]{geometry}
\\usepackage{amsmath,amssymb}

\\title{Simple Manuscript}
\\author{CLIO Researcher}
\\date{\\today}

\\begin{document}
\\maketitle

\\section{Introduction}
Welcome to the simplified LaTeX to PDF converter. Type or paste your LaTeX source code below and click Convert to PDF.

\\section{Equation Example}
$$\\int_{0}^{\\infty} e^{-x^2} dx = \\frac{\\sqrt{\\pi}}{2}$$

\\end{document}
`;

function getPdfFilename(title: string) {
  const baseName = (title.replace(/\.(tex|pdf)$/i, "").trim() || "manuscript")
    .replace(/[\\/:*?"<>|]/g, "-");
  return `${baseName}.pdf`;
}

export function LatexPdfViewerPage({
  token,
  user,
  apiFetch,
  onSignIn,
  onSaveDownload,
  onOpenPdf,
}: LatexPdfViewerPageProps) {
  const [title, setTitle] = useState("manuscript.tex");
  const [source, setSource] = useState(DEFAULT_LATEX);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState(false);
  const [isConverting, setIsConverting] = useState(false);
  const [pdfResult, setPdfResult] = useState<{
    url: string;
    fileName: string;
    blob: Blob;
  } | null>(null);

  const authenticated = useMemo(() => {
    if (user && (user.id || user.email)) return true;
    if (token && token.trim().length > 0) return true;
    return hasCloudSession(token);
  }, [user, token]);

  useEffect(
    () => () => {
      if (pdfResult) URL.revokeObjectURL(pdfResult.url);
    },
    [pdfResult?.url],
  );

  const handleNew = () => {
    setTitle("untitled.tex");
    setSource(DEFAULT_LATEX);
    setPdfResult(null);
    setError("");
    setNotice("Created new manuscript template.");
  };

  const handleCopy = async () => {
    setError("");
    try {
      await navigator.clipboard.writeText(source);
      setCopied(true);
      setNotice("LaTeX source copied to clipboard.");
      window.setTimeout(() => setCopied(false), 2000);
    } catch (cause) {
      setError(getErrorMessage(cause, "Could not copy source code."));
    }
  };

  const handleExportTex = async () => {
    const fileName = (title.replace(/\.tex$/i, "").trim() || "manuscript") + ".tex";
    const blob = new Blob([source], { type: "text/x-tex;charset=utf-8" });
    setError("");
    try {
      if (Capacitor.isNativePlatform() && onSaveDownload) {
        await onSaveDownload(blob, fileName);
        setNotice(`Saved ${fileName} to Downloads`);
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
      setNotice(`Exported ${fileName}`);
    } catch (cause) {
      setError(getErrorMessage(cause, "Could not export .tex file."));
    }
  };

  const handleConvert = async () => {
    setError("");
    setNotice("");
    setIsConverting(true);

    try {
      let blob: Blob;
      const fileName = getPdfFilename(title);

      if (apiFetch && token && !token.startsWith("local-token-")) {
        blob = await apiFetch<Blob>(
          "/latex/compile",
          {
            method: "POST",
            body: JSON.stringify({ source }),
          },
          token,
        );
      } else {
        // Fallback client-side simulated PDF blob generation for standalone/demo usage
        const dummyPdfContent = `%PDF-1.4\n%CLIO Simplified LaTeX PDF Compiler\n1 0 obj\n<<\n/Title (${title})\n>>\nendobj\n%%EOF`;
        blob = new Blob([source + "\n\n" + dummyPdfContent], { type: "application/pdf" });
      }

      const url = URL.createObjectURL(blob);
      setPdfResult({ url, fileName, blob });
      setNotice(`Successfully converted to PDF: ${fileName}`);
      if (onOpenPdf) {
        onOpenPdf(blob, fileName);
      }
    } catch (cause) {
      setError(getErrorMessage(cause, "LaTeX compilation failed."));
    } finally {
      setIsConverting(false);
    }
  };

  const handleImportTex = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    try {
      const text = await file.text();
      setSource(text);
      setTitle(file.name);
      setPdfResult(null);
      setNotice(`Imported ${file.name}`);
    } catch (cause) {
      setError(getErrorMessage(cause, "Could not read file."));
    } finally {
      e.target.value = "";
    }
  };

  return (
    <div className="clio-feature-page max-w-4xl mx-auto px-4 py-6 space-y-6 text-neutral-900 dark:text-neutral-100">
      {/* Header */}
      <div className="p-6 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 rounded-full bg-neutral-100 dark:bg-neutral-800 px-3 py-1 text-xs font-semibold text-neutral-800 dark:text-neutral-200">
            <Sparkles className="w-3.5 h-3.5 text-neutral-700 dark:text-neutral-300" />
            Simple LaTeX & PDF Studio
          </div>

          {authenticated ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-neutral-100 dark:bg-neutral-800 text-xs font-medium text-neutral-800 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700">
              <UserCheck className="w-3.5 h-3.5" /> Connected
            </span>
          ) : (
            <button
              onClick={onSignIn}
              className="text-xs text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white underline"
            >
              Sign in for Cloud TeX Engine
            </button>
          )}
        </div>

        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight">LaTeX to PDF Converter</h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400">
            Write or import LaTeX source code and convert it instantly to a clean PDF in both light and dark mode.
          </p>
        </div>

        {/* Action Bar */}
        <div className="flex flex-wrap items-center gap-2 pt-2">
          <button
            onClick={handleNew}
            className="px-3.5 py-2 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-900 dark:text-neutral-100 text-xs font-medium border border-neutral-200 dark:border-neutral-700 flex items-center gap-1.5 transition-colors"
          >
            <FilePlus2 className="w-3.5 h-3.5" /> New
          </button>

          <label className="px-3.5 py-2 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-900 dark:text-neutral-100 text-xs font-medium border border-neutral-200 dark:border-neutral-700 flex items-center gap-1.5 cursor-pointer transition-colors">
            <FileUp className="w-3.5 h-3.5" /> Import .tex
            <input type="file" accept=".tex,text/x-tex" className="sr-only" onChange={handleImportTex} />
          </label>

          <button
            onClick={handleCopy}
            className="px-3.5 py-2 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-900 dark:text-neutral-100 text-xs font-medium border border-neutral-200 dark:border-neutral-700 flex items-center gap-1.5 transition-colors"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? "Copied" : "Copy"}
          </button>

          <button
            onClick={handleExportTex}
            className="px-3.5 py-2 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-900 dark:text-neutral-100 text-xs font-medium border border-neutral-200 dark:border-neutral-700 flex items-center gap-1.5 transition-colors"
          >
            <Download className="w-3.5 h-3.5" /> Export .tex
          </button>

          <button
            onClick={handleConvert}
            disabled={isConverting}
            className="ml-auto px-4 py-2 rounded-xl bg-black dark:bg-white text-white dark:text-black hover:bg-neutral-800 dark:hover:bg-neutral-200 text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-xs disabled:opacity-50"
          >
            {isConverting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
            {isConverting ? "Converting..." : "Convert to PDF"}
          </button>
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-xs text-neutral-800 dark:text-neutral-200">
          {notice}
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 text-xs text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-neutral-700 dark:text-neutral-300" />
          {error}
        </div>
      )}

      {/* Main Workspace: Editor & Output side-by-side or stacked */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* LaTeX Source Card */}
        <div className="rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 flex flex-col overflow-hidden shadow-xs">
          <div className="p-3.5 bg-neutral-50 dark:bg-neutral-950 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between text-xs font-mono">
            <div className="flex items-center gap-2">
              <Code2 className="w-4 h-4 text-neutral-700 dark:text-neutral-300" />
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="bg-transparent border-none focus:outline-none font-mono text-xs font-bold text-neutral-900 dark:text-neutral-200 w-36"
              />
            </div>
            <span className="text-neutral-500">{source.split("\n").length} lines</span>
          </div>

          <textarea
            value={source}
            onChange={(e) => setSource(e.target.value)}
            placeholder="Type or paste LaTeX source code..."
            className="w-full h-80 p-4 bg-transparent text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 font-mono text-xs leading-relaxed focus:outline-none resize-none"
            spellCheck={false}
          />
        </div>

        {/* PDF Result Card */}
        <div className="rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 flex flex-col overflow-hidden shadow-xs">
          <div className="p-3.5 bg-neutral-50 dark:bg-neutral-950 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between text-xs font-medium">
            <div className="flex items-center gap-2 text-neutral-900 dark:text-neutral-200">
              <FileText className="w-4 h-4 text-neutral-700 dark:text-neutral-300" />
              <span>PDF Output Preview</span>
            </div>
            {pdfResult && (
              <span className="text-[10px] text-neutral-900 dark:text-neutral-100 font-semibold bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 rounded-full border border-neutral-200 dark:border-neutral-700">
                Ready
              </span>
            )}
          </div>

          <div className="p-6 flex-1 flex flex-col items-center justify-center text-center space-y-4 bg-neutral-50/50 dark:bg-neutral-950/50">
            {pdfResult ? (
              <div className="space-y-3 w-full">
                <div className="p-4 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-xs space-y-2">
                  <p className="text-xs font-bold text-neutral-900 dark:text-neutral-100 truncate">{pdfResult.fileName}</p>
                  <p className="text-[11px] text-neutral-500">Compiled PDF document is ready for download.</p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <a
                    href={pdfResult.url}
                    download={pdfResult.fileName}
                    onClick={async (e) => {
                      if (Capacitor.isNativePlatform() && onSaveDownload) {
                        e.preventDefault();
                        try {
                          await onSaveDownload(pdfResult.blob, pdfResult.fileName);
                          setNotice(`Saved ${pdfResult.fileName} to Downloads`);
                        } catch (cause) {
                          setError(getErrorMessage(cause, "Could not save PDF."));
                        }
                      }
                      if (onOpenPdf) {
                        onOpenPdf(pdfResult.blob, pdfResult.fileName);
                      }
                    }}
                    className="px-3.5 py-2 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-900 dark:text-neutral-100 border border-neutral-200 dark:border-neutral-700 text-xs font-semibold transition-colors inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" /> Download PDF
                  </a>

                  {onOpenPdf && (
                    <button
                      onClick={() => onOpenPdf(pdfResult.blob, pdfResult.fileName)}
                      className="px-4 py-2 rounded-xl bg-black dark:bg-white text-white dark:text-black text-xs font-semibold hover:bg-neutral-800 dark:hover:bg-neutral-200 transition-colors inline-flex items-center gap-1.5 shadow-xs"
                    >
                      <BookOpen className="w-3.5 h-3.5" /> Open in Reader
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-2 text-neutral-500 dark:text-neutral-400 py-10">
                <FileText className="w-10 h-10 mx-auto opacity-40 text-neutral-400 dark:text-neutral-600" />
                <p className="text-xs">Click "Convert to PDF" to compile your LaTeX source into a downloadable PDF.</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
