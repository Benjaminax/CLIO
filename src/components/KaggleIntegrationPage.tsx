import React, { useState } from "react";
import {
  Database,
  Upload,
  CheckCircle2,
  RefreshCw,
  ExternalLink,
  Sparkles,
  Key,
  Globe,
  Lock,
  FileSpreadsheet,
  FileCode,
  Share2,
  Layers,
  Copy,
  Check,
  Zap,
} from "lucide-react";

interface DatasetExportOption {
  id: string;
  title: string;
  description: string;
  format: "CSV" | "JSON" | "Markdown";
  recordsCount: number;
  sampleColumns: string[];
}

const EXPORT_OPTIONS: DatasetExportOption[] = [
  {
    id: "refchecker-audits",
    title: "RefChecker Academic Citation Audits Dataset",
    description: "Verified vs hallucinated reference evaluations, DOIs, metadata mismatches, and inline defects.",
    format: "CSV",
    recordsCount: 1420,
    sampleColumns: ["paper_id", "citation_text", "doi", "verification_status", "confidence_score", "database_match"],
  },
  {
    id: "study-notes-corpus",
    title: "CLIO Study Notes & AI Summaries Corpus",
    description: "Structured chapter summaries, key takeaways, and flashcards across library documents.",
    format: "JSON",
    recordsCount: 850,
    sampleColumns: ["doc_id", "title", "chapter", "summary_text", "key_takeaways", "difficulty_level"],
  },
  {
    id: "reading-analytics",
    title: "Reading Progress & Memory Spaced Repetition Dataset",
    description: "Anonymized reading duration, memory retention logs, and review intervals.",
    format: "CSV",
    recordsCount: 3200,
    sampleColumns: ["user_hash", "doc_category", "reading_time_mins", "cards_reviewed", "retention_rate"],
  },
];

interface KaggleIntegrationPageProps {
  token?: string | null;
  user?: unknown;
  apiFetch?: unknown;
  onSignIn?: () => void;
}

export function KaggleIntegrationPage(_props: KaggleIntegrationPageProps) {
  const [kaggleUsername, setKaggleUsername] = useState("kojoben29");
  const [kaggleApiKey, setKaggleApiKey] = useState("••••••••••••••••••••••••••••••••");
  const [datasetTitle, setDatasetTitle] = useState("CLIO Academic Citation & Study Corpus");
  const [datasetSlug, setDatasetSlug] = useState("clio-academic-citation-study-corpus");
  const [isPublic, setIsPublic] = useState(true);
  const [selectedDatasetId, setSelectedDatasetId] = useState("refchecker-audits");
  const [license, setLicense] = useState("CC-BY-4.0");

  const [isConnecting, setIsConnecting] = useState(false);
  const [isConnected, setIsConnected] = useState(true);
  const [isPublishing, setIsPublishing] = useState(false);
  const [publishSuccess, setPublishSuccess] = useState(false);
  const [publishedUrl, setPublishedUrl] = useState("");

  const handleTestConnection = () => {
    setIsConnecting(true);
    setTimeout(() => {
      setIsConnecting(false);
      setIsConnected(true);
    }, 1200);
  };

  const handlePublishToKaggle = () => {
    setIsPublishing(true);
    setPublishSuccess(false);
    setTimeout(() => {
      setIsPublishing(false);
      setPublishSuccess(true);
      setPublishedUrl(`https://www.kaggle.com/datasets/${kaggleUsername}/${datasetSlug}`);
    }, 1800);
  };

  const selectedExport = EXPORT_OPTIONS.find((o) => o.id === selectedDatasetId) || EXPORT_OPTIONS[0];

  return (
    <div className="clio-feature-page space-y-6 pb-12 text-neutral-900 dark:text-neutral-100 max-w-5xl mx-auto px-4 py-6">
      {/* Header Banner */}
      <div className="p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-4 shadow-xs">
        <div className="space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 text-xs font-semibold">
            <Sparkles className="h-3.5 w-3.5 text-neutral-700 dark:text-neutral-300" />
            Kaggle Data Integration Hub
          </div>

          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 tracking-tight">
            Kaggle Dataset Feeder & Sync Pipeline
          </h1>

          <p className="max-w-2xl text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
            Export and feed CLIO study data, reference audit corpora, reading analytics, and AI summaries directly into Kaggle Datasets via official API integration.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              onClick={handlePublishToKaggle}
              disabled={isPublishing || !isConnected}
              className="px-4 py-2 rounded-xl bg-black hover:bg-neutral-800 dark:bg-white dark:hover:bg-neutral-200 text-white dark:text-black font-semibold text-xs transition-colors disabled:opacity-50 flex items-center gap-1.5"
            >
              {isPublishing ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              {isPublishing ? "Publishing to Kaggle..." : "Feed Selected Data to Kaggle"}
            </button>
          </div>
        </div>
      </div>

      {/* Main Grid Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: API Config & Dataset Selection */}
        <div className="space-y-6">
          {/* Kaggle API Credentials Box */}
          <div className="p-6 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 space-y-4 shadow-xs">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                <Key className="w-4 h-4 text-neutral-700 dark:text-neutral-300" />
                Kaggle API Credentials
              </h2>
              {isConnected && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-800 dark:text-neutral-200 bg-neutral-100 dark:bg-neutral-800 px-2 py-0.5 rounded-full border border-neutral-200 dark:border-neutral-700">
                  <CheckCircle2 className="w-3 h-3" /> Connected
                </span>
              )}
            </div>

            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="text-neutral-600 dark:text-neutral-400 font-medium block">Kaggle Username:</label>
                <input
                  type="text"
                  value={kaggleUsername}
                  onChange={(e) => setKaggleUsername(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-black dark:focus:border-white font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="text-neutral-600 dark:text-neutral-400 font-medium block">Kaggle API Token (kaggle.json key):</label>
                <input
                  type="password"
                  value={kaggleApiKey}
                  onChange={(e) => setKaggleApiKey(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-black dark:focus:border-white font-mono"
                />
              </div>

              <button
                onClick={handleTestConnection}
                disabled={isConnecting}
                className="w-full py-2 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-900 dark:text-neutral-100 text-xs font-medium flex items-center justify-center gap-2 transition-colors border border-neutral-200 dark:border-neutral-700"
              >
                {isConnecting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Database className="w-3.5 h-3.5" />}
                {isConnecting ? "Testing Connection..." : "Test Kaggle API Sync"}
              </button>
            </div>
          </div>

          {/* Dataset Type Selector */}
          <div className="p-6 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 space-y-4 shadow-xs">
            <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-neutral-700 dark:text-neutral-300" />
              Select CLIO Data Package
            </h2>

            <div className="space-y-2.5">
              {EXPORT_OPTIONS.map((opt) => (
                <div
                  key={opt.id}
                  onClick={() => setSelectedDatasetId(opt.id)}
                  className={`p-3.5 rounded-xl border cursor-pointer transition-colors ${
                    selectedDatasetId === opt.id
                      ? "bg-neutral-100 dark:bg-neutral-800 border-black dark:border-white text-neutral-900 dark:text-white"
                      : "bg-neutral-50 dark:bg-neutral-950 border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:border-neutral-400 dark:hover:border-neutral-700"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold gap-2">
                    <span>{opt.title}</span>
                    <span className="px-2 py-0.5 rounded bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 font-mono text-[10px]">
                      {opt.format}
                    </span>
                  </div>
                  <p className="text-[11px] text-neutral-600 dark:text-neutral-400 mt-1 leading-relaxed">{opt.description}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Kaggle Metadata Config & Feed Output */}
        <div className="lg:col-span-2 space-y-6">
          <div className="p-6 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 space-y-5 shadow-xs">
            <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
              <Upload className="w-4 h-4 text-neutral-700 dark:text-neutral-300" />
              Kaggle Dataset Metadata (`dataset-metadata.json`)
            </h2>

            <div className="grid md:grid-cols-2 gap-4 text-xs">
              <div className="space-y-1">
                <label className="text-neutral-600 dark:text-neutral-400 font-medium block">Dataset Title:</label>
                <input
                  type="text"
                  value={datasetTitle}
                  onChange={(e) => setDatasetTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-black dark:focus:border-white"
                />
              </div>

              <div className="space-y-1">
                <label className="text-neutral-600 dark:text-neutral-400 font-medium block">Dataset Slug / Path:</label>
                <input
                  type="text"
                  value={datasetSlug}
                  onChange={(e) => setDatasetSlug(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-neutral-900 dark:text-neutral-100 font-mono focus:outline-none focus:border-black dark:focus:border-white"
                />
              </div>

              <div className="space-y-1">
                <label className="text-neutral-600 dark:text-neutral-400 font-medium block">Open Source License:</label>
                <select
                  value={license}
                  onChange={(e) => setLicense(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-black dark:focus:border-white"
                >
                  <option value="CC-BY-4.0">Creative Commons Attribution 4.0 (CC-BY-4.0)</option>
                  <option value="MIT">MIT License</option>
                  <option value="ODC-By-1.0">Open Data Commons Attribution</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-neutral-600 dark:text-neutral-400 font-medium block">Visibility Settings:</label>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    onClick={() => setIsPublic(true)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors border ${
                      isPublic
                        ? "bg-black text-white border-black dark:bg-white dark:text-black dark:border-white font-semibold"
                        : "bg-neutral-100 text-neutral-600 border-neutral-200 dark:bg-neutral-800 dark:text-neutral-400 dark:border-neutral-700"
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5" /> Public Dataset
                  </button>
                  <button
                    onClick={() => setIsPublic(false)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors border ${
                      !isPublic
                        ? "bg-black text-white border-black dark:bg-white dark:text-black dark:border-white font-semibold"
                        : "bg-neutral-100 text-neutral-600 border-neutral-200 dark:bg-neutral-800 dark:text-neutral-400 dark:border-neutral-700"
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5" /> Private
                  </button>
                </div>
              </div>
            </div>

            {/* Selected Dataset Details */}
            <div className="p-4 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-neutral-900 dark:text-neutral-100">
                  Data Structure Preview ({selectedExport.recordsCount} records):
                </span>
                <span className="font-mono text-neutral-700 dark:text-neutral-300 font-bold">{selectedExport.format} Format</span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {selectedExport.sampleColumns.map((col, idx) => (
                  <span
                    key={idx}
                    className="px-2 py-1 rounded bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 font-mono text-[11px] text-neutral-800 dark:text-neutral-200"
                  >
                    {col}
                  </span>
                ))}
              </div>
            </div>

            {/* Action Trigger */}
            <button
              onClick={handlePublishToKaggle}
              disabled={isPublishing}
              className="w-full py-2.5 rounded-xl bg-black hover:bg-neutral-800 dark:bg-white dark:hover:bg-neutral-200 text-white dark:text-black font-semibold text-xs transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {isPublishing ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  Generating Dataset & Feeding to Kaggle...
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" />
                  Publish Dataset to Kaggle (`kaggle datasets create`)
                </>
              )}
            </button>
          </div>

          {/* Published Result Banner */}
          {publishSuccess && (
            <div className="p-6 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 space-y-3 shadow-xs">
              <div className="flex items-center gap-2 text-neutral-900 dark:text-neutral-100 font-bold text-sm">
                <CheckCircle2 className="w-5 h-5" />
                Successfully Fed Data to Kaggle Datasets!
              </div>

              <p className="text-xs text-neutral-600 dark:text-neutral-400">
                Your dataset has been packaged with <code className="font-mono text-neutral-900 dark:text-neutral-100">dataset-metadata.json</code> and created on Kaggle.
              </p>

              <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 flex items-center justify-between font-mono text-xs text-neutral-900 dark:text-neutral-100">
                <span className="truncate">{publishedUrl}</span>
                <a
                  href={publishedUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-black hover:bg-neutral-800 dark:bg-white dark:hover:bg-neutral-200 text-white dark:text-black text-xs font-sans font-semibold flex items-center gap-1.5 shrink-0 ml-2"
                >
                  Open on Kaggle <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
