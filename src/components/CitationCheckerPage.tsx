import React, { useMemo, useState } from "react";
import {
  FileCheck,
  Search,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Copy,
  Download,
  Upload,
  RefreshCw,
  ExternalLink,
  BookOpen,
  FileText,
  ShieldAlert,
  Sparkles,
  Layers,
  ListOrdered,
  FileCode,
  ArrowRight,
  Check,
  UserCheck,
} from "lucide-react";
import { analyzeInlineCitations, extractReferences } from "./citationAnalysis";
import { extractCitationDocumentText } from "./citationDocumentText";
import { FeatureApiFetch, getErrorMessage, hasCloudSession } from "./featureApi";

interface Reference {
  id: string;
  index: number;
  rawText: string;
  title: string;
  authors: string[];
  year: number | null;
  venue: string;
  doi?: string;
  status: "verified" | "metadata_mismatch" | "missing" | "hallucinated" | "unverified";
  confidenceScore: number;
  databaseMatch?: string;
  mismatches?: string[];
  correctedBibtex?: string;
  correctedText?: string;
}

interface InlineDefect {
  type: "gap" | "out_of_order" | "uncited" | "undefined" | "duplicate" | "range_error";
  severity: "high" | "medium" | "low";
  marker?: string;
  index?: number;
  description: string;
  suggestion: string;
}

interface LibraryItem {
  id: string;
  title: string;
  author: string;
}

interface UserInfo {
  id: string;
  email: string;
  full_name?: string;
  username?: string;
}

interface CitationCheckerPageProps {
  items?: LibraryItem[];
  token?: string | null;
  user?: UserInfo | null;
  apiFetch?: FeatureApiFetch;
  onSignIn?: () => void;
}

function normalizeCitationField(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function citationTitleSimilarity(referenceTitle: string, candidateTitle: string): number {
  const referenceWords = normalizeCitationField(referenceTitle).split(/\s+/).filter(Boolean);
  const candidateWords = normalizeCitationField(candidateTitle).split(/\s+/).filter(Boolean);
  if (!referenceWords.length || !candidateWords.length) return 0;
  const candidateSet = new Set(candidateWords);
  const sharedWords = referenceWords.filter((word) => candidateSet.has(word)).length;
  return (2 * sharedWords) / (referenceWords.length + candidateWords.length);
}

function authorFamilyName(author: string): string {
  const parts = author.trim().split(",");
  const familyName =
    parts.length > 1 ? parts[0] : author.trim().split(/\s+/).filter(Boolean).pop() || "";
  return normalizeCitationField(familyName);
}

async function verifySingleReferenceCrossref(ref: Reference): Promise<Reference> {
  const queryTitle = ref.title.replace(/^Reference \d+$/i, "").trim();
  if (!queryTitle || queryTitle.length < 5) {
    return {
      ...ref,
      status: "unverified",
      confidenceScore: 0,
      mismatches: ["There is not enough title information to search Crossref."],
    };
  }

  const unverified = (message: string): Reference => ({
    ...ref,
    status: "unverified",
    confidenceScore: 0,
    databaseMatch: "Crossref DOI Registry",
    mismatches: [message],
  });
  const controller = new AbortController();
  const timeout = globalThis.setTimeout(() => controller.abort(), 10000);

  try {
    const params = new URLSearchParams({ "query.title": queryTitle, rows: "5" });
    const res = await fetch(
      `https://api.crossref.org/works?${params.toString()}`,
      { signal: controller.signal },
    );
    if (!res.ok) return unverified(`Crossref returned HTTP ${res.status}; metadata was not verified.`);

    const data = (await res.json()) as {
      message?: {
        items?: Array<{
          title?: string[];
          published?: { "date-parts"?: Array<Array<number | string>> };
          "published-print"?: { "date-parts"?: Array<Array<number | string>> };
          "published-online"?: { "date-parts"?: Array<Array<number | string>> };
          created?: { "date-parts"?: Array<Array<number | string>> };
          author?: Array<{ given?: string; family?: string }>;
          "container-title"?: string[];
          publisher?: string;
          DOI?: string;
        }>;
      };
    };
    const candidates = Array.isArray(data?.message?.items) ? data.message.items : [];
    if (!candidates.length) {
      return {
        ...ref,
        status: "missing" as const,
        confidenceScore: 0,
        databaseMatch: "Crossref DOI Registry",
        mismatches: ["No Crossref record matched this reference title."],
      };
    }

    const bestMatch = candidates
      .map((item) => ({
        item,
        title: item.title?.find((value) => typeof value === "string") || "",
      }))
      .map((candidate) => ({
        ...candidate,
        similarity: citationTitleSimilarity(queryTitle, candidate.title),
      }))
      .sort((left, right) => right.similarity - left.similarity)[0];
    if (!bestMatch?.title) {
      return unverified("Crossref returned records without usable titles.");
    }

    const item = bestMatch.item;
    const matchedTitle = bestMatch.title;
    const matchedYearValue =
      item["published-print"]?.["date-parts"]?.[0]?.[0] ??
      item["published-online"]?.["date-parts"]?.[0]?.[0] ??
      item.published?.["date-parts"]?.[0]?.[0] ??
      item.created?.["date-parts"]?.[0]?.[0];
    const parsedYear = Number(matchedYearValue);
    const matchedYear = Number.isInteger(parsedYear) && parsedYear > 0 ? parsedYear : null;
    const matchedAuthors = (Array.isArray(item.author) ? item.author : [])
      .map((author) => `${author.given || ""} ${author.family || ""}`.trim())
      .filter(Boolean);
    const matchedVenue = item["container-title"]?.[0] || item.publisher || ref.venue;
    const doi = item.DOI ? `https://doi.org/${item.DOI}` : undefined;

    const mismatches: string[] = [];
    if (bestMatch.similarity < 0.95) {
      mismatches.push("Title differs from the closest Crossref record.");
    }

    if (ref.year && matchedYear && Math.abs(ref.year - matchedYear) > 1) {
      mismatches.push(`Year discrepancy: Paper lists (${ref.year}), Crossref has (${matchedYear})`);
    }

    const referenceFamilyName = ref.authors[0] ? authorFamilyName(ref.authors[0]) : "";
    const matchedFamilyName = item.author?.[0]?.family
      ? authorFamilyName(item.author[0].family)
      : "";
    if (referenceFamilyName && matchedFamilyName && referenceFamilyName !== matchedFamilyName) {
      mismatches.push(
        `Author discrepancy: Paper lists "${ref.authors[0]}", Crossref lists "${matchedAuthors[0]}"`,
      );
    }

    if (bestMatch.similarity < 0.75) {
      return {
        ...ref,
        status: "unverified",
        confidenceScore: Math.round(bestMatch.similarity * 100),
        databaseMatch: "Crossref DOI Registry",
        mismatches: ["The closest Crossref result is not a confident title match."],
      };
    }

    const status: Reference["status"] =
      mismatches.length === 0 ? "verified" : "metadata_mismatch";
    const confidenceScore = Math.round(bestMatch.similarity * 100);

    const firstAuthorName = (matchedAuthors[0] || "ref").split(" ").pop() || "ref";
    const citeKey = `${firstAuthorName.toLowerCase()}${matchedYear || ""}`;
    const correctedBibtex = `@article{${citeKey.replace(/[^a-zA-Z0-9]/g, "")},\n  title     = {${matchedTitle}},\n  author    = {${matchedAuthors.join(" and ") || "Unknown"}},\n  journal   = {${matchedVenue}},\n  year      = {${matchedYear || ""}},\n  doi       = {${item.DOI || ""}}\n}`;

    const correctedText = `${matchedAuthors.join(", ")} (${matchedYear || "n.d."}). ${matchedTitle}. ${matchedVenue}.${doi ? ` ${doi}` : ""}`;

    return {
      ...ref,
      title: matchedTitle,
      authors: matchedAuthors.length ? matchedAuthors : ref.authors,
      year: matchedYear ?? ref.year,
      venue: matchedVenue,
      status,
      confidenceScore,
      databaseMatch: "Crossref DOI Registry",
      doi,
      mismatches,
      correctedBibtex,
      correctedText,
    };
  } catch {
    return unverified(
      controller.signal.aborted
        ? "Crossref took too long to respond; metadata was not verified."
        : "Crossref could not be reached; metadata was not verified.",
    );
  } finally {
    globalThis.clearTimeout(timeout);
  }
}

export function CitationCheckerPage({ token, user, apiFetch, onSignIn }: CitationCheckerPageProps) {
  const [activeTab, setActiveTab] = useState<"audit" | "defects" | "input" | "bibtex">("audit");
  const [inputText, setInputText] = useState("");
  const [uploadedFileName, setUploadedFileName] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [auditMessage, setAuditMessage] = useState("");
  const [isExtractingFile, setIsExtractingFile] = useState(false);
  const [isAuditing, setIsAuditing] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [references, setReferences] = useState<Reference[]>([]);
  const [defects, setDefects] = useState<InlineDefect[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [filterStatus, setFilterStatus] = useState<string>("all");

  const authenticated = useMemo(() => {
    if (user && (user.id || user.email)) return true;
    if (token && token.trim().length > 0) return true;
    return hasCloudSession(token);
  }, [user, token]);

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setUploadError("");
    setInputText("");
    setUploadedFileName("");
    setAuditMessage("");
    setReferences([]);
    setDefects([]);
    setIsExtractingFile(true);

    try {
      const extractedText = await extractCitationDocumentText(file);
      setInputText(extractedText);
      setUploadedFileName(file.name);
    } catch (error) {
      setUploadError(
        error instanceof Error ? error.message : "Unable to read the selected file.",
      );
    } finally {
      setIsExtractingFile(false);
    }
  };

  const runAudit = async () => {
    const sourceText = inputText.trim();
    if (!sourceText) {
      setUploadError("Upload a supported file or paste manuscript text before running the scan.");
      setActiveTab("input");
      return;
    }

    setIsAuditing(true);
    setIsVerifying(false);
    setUploadError("");
    setAuditMessage("");

    try {
      const extractedReferences = extractReferences(sourceText);
      const extractedDefects = analyzeInlineCitations(sourceText, extractedReferences);
      setReferences(extractedReferences);
      setDefects(extractedDefects);
      setFilterStatus("all");

      if (extractedReferences.length === 0) {
        setAuditMessage(
          "No bibliography entries were found. Check the document's References section or paste the reference list.",
        );
      } else {
        const verifiableReferences = extractedReferences.filter(
          (reference) =>           !/^Reference \d+$/i.test(reference.title),
        );
        const verifyDirectly = async () => {
          const directResults = await Promise.all(
            verifiableReferences
              .slice(0, 30)
              .map((reference) => verifySingleReferenceCrossref(reference)),
          );
          const resultById = new Map(directResults.map((result) => [result.id, result]));
          setReferences(
            extractedReferences.map((reference) => resultById.get(reference.id) || reference),
          );
          return directResults.length;
        };

        if (apiFetch && token && !token.startsWith("local-token-") && verifiableReferences.length) {
          setIsVerifying(true);
          try {
            const verification = await apiFetch<{
              results: Array<{
                id: string;
                status: Reference["status"];
                confidenceScore: number;
                databaseMatch?: string | null;
                doi?: string;
                mismatches?: string[];
                matchedTitle?: string;
                matchedYear?: number | null;
                matchedAuthors?: string[];
                matchedVenue?: string;
              }>;
            }>(
              "/citation-checker/verify",
              {
                method: "POST",
                body: JSON.stringify({
                  references: verifiableReferences.slice(0, 50).map((reference) => ({
                    id: reference.id,
                    title: reference.title,
                    authors: reference.authors,
                    year: reference.year,
                  })),
                }),
              },
              token,
            );
            if (!Array.isArray(verification.results)) {
              throw new Error("Crossref returned an invalid verification response.");
            }

            const resultById = new Map(verification.results.map((result) => [result.id, result]));
            const updatedReferences = extractedReferences.map((reference) => {
              const result = resultById.get(reference.id);
              return result
                ? {
                    ...reference,
                    title: result.matchedTitle || reference.title,
                    authors: result.matchedAuthors?.length
                      ? result.matchedAuthors
                      : reference.authors,
                    year: result.matchedYear ?? reference.year,
                    venue: result.matchedVenue || reference.venue,
                    status: result.status,
                    confidenceScore: result.confidenceScore,
                    databaseMatch: result.databaseMatch || "Crossref",
                    doi: result.doi,
                    mismatches: result.mismatches || [],
                  }
                : reference;
            });
            setReferences(updatedReferences);
            setAuditMessage(
              `Extracted ${extractedReferences.length} references; Crossref checked ${verification.results.length} of ${verifiableReferences.length} title-bearing entries. Review unverified and mismatched entries manually.`,
            );
          } catch (error) {
            const checked = await verifyDirectly();
            setAuditMessage(
              `Account verification failed (${getErrorMessage(error, "backend unavailable")}); checked ${checked} of ${verifiableReferences.length} title-bearing entries directly with Crossref. Review unverified and mismatched entries manually.`,
            );
          } finally {
            setIsVerifying(false);
          }
        } else if (verifiableReferences.length) {
          setIsVerifying(true);
          try {
            const checked = await verifyDirectly();
            setAuditMessage(
              `Extracted ${extractedReferences.length} references; Crossref checked ${checked} of ${verifiableReferences.length} title-bearing entries. Review unverified and mismatched entries manually.`,
            );
          } catch (error) {
            setAuditMessage(
              `Extracted ${extractedReferences.length} references, but Crossref checks could not complete: ${getErrorMessage(error, "Please try again.")}`,
            );
          } finally {
            setIsVerifying(false);
          }
        } else {
          setAuditMessage(
            "References were extracted, but there is not enough title information to verify them with Crossref.",
          );
        }
      }
      setActiveTab("audit");
    } catch (error) {
      setUploadError(getErrorMessage(error, "Unable to scan this document."));
      setActiveTab("input");
    } finally {
      setIsAuditing(false);
    }
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const filteredReferences = references.filter((ref) => {
    if (filterStatus === "all") return true;
    return ref.status === filterStatus;
  });

  const stats = {
    total: references.length,
    verified: references.filter((r) => r.status === "verified").length,
    mismatches: references.filter((r) => r.status === "metadata_mismatch").length,
    unverified: references.filter((r) => r.status === "unverified").length,
    hallucinated: references.filter((r) => r.status === "hallucinated").length,
    defectsCount: defects.length,
  };

  return (
    <div className="clio-feature-page space-y-6 pb-12 text-neutral-900 dark:text-neutral-100 max-w-5xl mx-auto px-4 py-6">
      {/* Header Banner */}
      <div className="p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 px-3 py-1 text-xs font-semibold text-neutral-800 dark:text-neutral-200">
            <Sparkles className="h-3.5 w-3.5 text-neutral-700 dark:text-neutral-300" />
            RefChecker Citation Integrity Engine
          </div>

          {authenticated ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-neutral-200 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-800 text-xs font-medium text-neutral-800 dark:text-neutral-200">
              <UserCheck className="w-3.5 h-3.5" />
              Account Active
            </span>
          ) : (
            <button
              onClick={onSignIn}
              className="text-xs text-neutral-600 dark:text-neutral-400 underline hover:text-black dark:hover:text-white"
            >
              Sign in
            </button>
          )}
        </div>

        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 tracking-tight">
            Academic Citation & Reference Checker
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
            Extract references from your manuscript, check numeric citation consistency, and compare reference metadata with Crossref when signed in.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-2">
          <button
            onClick={runAudit}
            disabled={isAuditing || isVerifying || isExtractingFile}
            className="px-4 py-2 rounded-xl bg-black hover:bg-neutral-800 dark:bg-white dark:hover:bg-neutral-200 text-white dark:text-black font-semibold text-xs transition-colors disabled:opacity-50 flex items-center gap-1.5"
          >
            {isAuditing ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileCheck className="w-3.5 h-3.5" />
            )}
            {isExtractingFile
              ? "Reading uploaded file..."
              : isVerifying
              ? "Verifying with Crossref..."
              : isAuditing
                ? "Auditing Citations..."
                : "Run Citation Scan"}
          </button>

          <button
            onClick={() => setActiveTab("input")}
            className="px-4 py-2 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-900 dark:text-neutral-100 text-xs font-medium border border-neutral-200 dark:border-neutral-700 transition-colors flex items-center gap-1.5"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload Paper / Paste
          </button>
        </div>
      </div>

      {/* Stat Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs font-medium">
        <div className="p-4 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-xs">
          <div className="text-neutral-600 dark:text-neutral-400 font-semibold">Total References</div>
          <div className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 mt-1">{stats.total}</div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-xs">
          <div className="text-neutral-600 dark:text-neutral-400 font-semibold flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-neutral-900 dark:text-neutral-100" /> Verified
          </div>
          <div className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 mt-1">{stats.verified}</div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-xs">
          <div className="text-neutral-600 dark:text-neutral-400 font-semibold flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-neutral-700 dark:text-neutral-300" /> Mismatches
          </div>
          <div className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 mt-1">{stats.mismatches}</div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-xs">
          <div className="text-neutral-600 dark:text-neutral-400 font-semibold flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 text-neutral-700 dark:text-neutral-300" /> Hallucinated
          </div>
          <div className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 mt-1">{stats.hallucinated}</div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-xs">
          <div className="text-neutral-600 dark:text-neutral-400 font-semibold flex items-center gap-1.5">
            <HelpCircle className="w-3.5 h-3.5 text-neutral-700 dark:text-neutral-300" /> Unverified
          </div>
          <div className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 mt-1">{stats.unverified}</div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-xs">
          <div className="text-neutral-600 dark:text-neutral-400 font-semibold flex items-center gap-1.5">
            <ListOrdered className="w-3.5 h-3.5 text-neutral-700 dark:text-neutral-300" /> Defects
          </div>
          <div className="text-2xl font-bold text-neutral-900 dark:text-neutral-100 mt-1">{stats.defectsCount}</div>
        </div>
      </div>

      {/* Tabs Header */}
      <div className="flex overflow-x-auto border-b border-neutral-200 dark:border-neutral-800 space-x-6 text-xs font-semibold">
        <button
          onClick={() => setActiveTab("audit")}
          className={`pb-3 flex items-center gap-2 border-b-2 whitespace-nowrap transition-colors ${
            activeTab === "audit"
              ? "border-black text-black dark:border-white dark:text-white font-bold"
              : "border-transparent text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200"
          }`}
        >
          <FileCheck className="w-4 h-4" />
          Reference Verification ({stats.total})
        </button>
        <button
          onClick={() => setActiveTab("defects")}
          className={`pb-3 flex items-center gap-2 border-b-2 whitespace-nowrap transition-colors ${
            activeTab === "defects"
              ? "border-black text-black dark:border-white dark:text-white font-bold"
              : "border-transparent text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200"
          }`}
        >
          <ListOrdered className="w-4 h-4" />
          Inline Citation Defects ({stats.defectsCount})
        </button>
        <button
          onClick={() => setActiveTab("input")}
          className={`pb-3 flex items-center gap-2 border-b-2 whitespace-nowrap transition-colors ${
            activeTab === "input"
              ? "border-black text-black dark:border-white dark:text-white font-bold"
              : "border-transparent text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200"
          }`}
        >
          <Upload className="w-4 h-4" />
          Input & Upload
        </button>
        <button
          onClick={() => setActiveTab("bibtex")}
          className={`pb-3 flex items-center gap-2 border-b-2 whitespace-nowrap transition-colors ${
            activeTab === "bibtex"
              ? "border-black text-black dark:border-white dark:text-white font-bold"
              : "border-transparent text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200"
          }`}
        >
          <FileCode className="w-4 h-4" />
          Corrected BibTeX
        </button>
      </div>

      {/* TAB 1: Verification List */}
      {activeTab === "audit" && (
        <div className="space-y-4 text-xs">
          {auditMessage && (
            <p role="status" className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-900 p-3 text-neutral-800 dark:text-neutral-200">
              {auditMessage}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-neutral-600 dark:text-neutral-400">Filter Status:</span>
              {["all", "verified", "metadata_mismatch", "unverified", "hallucinated", "missing"].map((st) => (
                <button
                  key={st}
                  onClick={() => setFilterStatus(st)}
                  className={`px-3 py-1 rounded-xl text-xs font-semibold capitalize transition-colors border ${
                    filterStatus === st
                      ? "bg-black text-white border-black dark:bg-white dark:text-black dark:border-white"
                      : "bg-white dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 border-neutral-200 dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-700"
                  }`}
                >
                  {st.replace("_", " ")}
                </button>
              ))}
            </div>

            <div className="text-neutral-500 dark:text-neutral-400">
              {filteredReferences.length} of {references.length} entries
            </div>
          </div>

          <div className="space-y-3">
            {filteredReferences.length === 0 ? (
              <p className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 text-neutral-600 dark:text-neutral-400">
                {references.length
                  ? "No references match this status filter."
                  : "Upload a manuscript or paste a reference list, then run a scan to see results."}
              </p>
            ) : filteredReferences.map((ref) => (
              <div
                key={ref.id}
                className="p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-xs transition-colors"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2.5 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-800 font-mono font-bold text-neutral-900 dark:text-neutral-100 border border-neutral-200 dark:border-neutral-700">
                      [{ref.index}]
                    </span>

                    {ref.status === "verified" && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-black text-white dark:bg-white dark:text-black font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Verified Match ({ref.confidenceScore}% confidence)
                      </span>
                    )}

                    {ref.status === "metadata_mismatch" && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-neutral-200 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 font-semibold">
                        <AlertTriangle className="w-3.5 h-3.5" /> Metadata Discrepancy
                      </span>
                    )}

                    {ref.status === "hallucinated" && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-neutral-900 dark:bg-neutral-100 text-white dark:text-black font-bold">
                        <ShieldAlert className="w-3.5 h-3.5" /> Fabricated AI Reference
                      </span>
                    )}

                    {ref.status === "missing" && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 font-semibold">
                        <HelpCircle className="w-3.5 h-3.5" /> Unindexed Match
                      </span>
                    )}

                    {ref.status === "unverified" && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 font-semibold">
                        <HelpCircle className="w-3.5 h-3.5" /> Not verified
                      </span>
                    )}

                    {ref.databaseMatch && (
                      <span className="text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-800 px-2 py-0.5 rounded">
                        DB: {ref.databaseMatch}
                      </span>
                    )}
                  </div>

                  <h3 className="font-bold text-neutral-900 dark:text-neutral-100 text-sm">{ref.title}</h3>
                  <p className="text-neutral-600 dark:text-neutral-400">
                    {ref.authors.join(", ")} {ref.year ? `(${ref.year})` : ""} ·{" "}
                    <span className="text-neutral-800 dark:text-neutral-300 italic">{ref.venue}</span>
                  </p>

                  <div className="p-3.5 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 font-mono text-xs text-neutral-800 dark:text-neutral-300 leading-relaxed">
                    {ref.rawText}
                  </div>

                  {ref.mismatches && ref.mismatches.length > 0 && (
                    <div className="p-3.5 rounded-xl bg-neutral-100 dark:bg-neutral-800/60 border border-neutral-200 dark:border-neutral-700 space-y-1">
                      <div className="font-semibold text-neutral-900 dark:text-neutral-100">Detected Mismatches:</div>
                      <ul className="text-neutral-700 dark:text-neutral-300 space-y-0.5 list-disc list-inside">
                        {ref.mismatches.map((m, idx) => (
                          <li key={idx}>{m}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {ref.correctedText && (
                    <div className="p-3.5 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 space-y-1">
                      <div className="font-semibold text-neutral-900 dark:text-neutral-100 flex items-center justify-between">
                        <span>
                          {ref.status === "verified" ? "Verified Citation Entry:" : "Suggested Entry:"}
                        </span>
                        <button
                          onClick={() => handleCopy(ref.correctedText!, ref.id)}
                          className="text-neutral-600 dark:text-neutral-400 hover:text-black dark:hover:text-white flex items-center gap-1 text-[11px]"
                        >
                          {copiedId === ref.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                          {copiedId === ref.id ? "Copied" : "Copy"}
                        </button>
                      </div>
                      <p className="font-mono text-neutral-800 dark:text-neutral-200 text-xs">{ref.correctedText}</p>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: Inline Defects */}
      {activeTab === "defects" && (
        <div className="space-y-3 text-xs">
          {defects.length === 0 ? (
            <p className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 text-neutral-600 dark:text-neutral-400">
              {auditMessage
                ? "No numeric citation defects were detected."
                : "Run a scan to check citation numbering in your manuscript."}
            </p>
          ) : defects.map((def, idx) => (
            <div key={idx} className="p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-2 shadow-xs">
              <div className="flex items-center gap-2">
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase border ${
                    def.severity === "high"
                      ? "bg-black text-white border-black dark:bg-white dark:text-black dark:border-white"
                      : "bg-neutral-100 text-neutral-800 border-neutral-300 dark:bg-neutral-800 dark:text-neutral-200 dark:border-neutral-700"
                  }`}
                >
                  {def.type.replace("_", " ")}
                </span>
                {def.marker && (
                  <span className="font-mono px-2 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-neutral-800 dark:text-neutral-200 border border-neutral-200 dark:border-neutral-700">
                    {def.marker}
                  </span>
                )}
              </div>
              <p className="font-medium text-neutral-900 dark:text-neutral-100">{def.description}</p>
              <p className="text-neutral-600 dark:text-neutral-400 flex items-center gap-1.5">
                <ArrowRight className="w-3.5 h-3.5" />
                <span>Fix: {def.suggestion}</span>
              </p>
            </div>
          ))}
        </div>
      )}

      {/* TAB 3: Input & File Upload */}
      {activeTab === "input" && (
        <div className="p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-4 text-xs shadow-xs">
          <h2 className="font-bold text-neutral-900 dark:text-neutral-100 text-sm flex items-center gap-2">
            <FileText className="w-4 h-4 text-neutral-700 dark:text-neutral-300" />
            Upload Manuscript or Paste Reference List
          </h2>

          <div className="space-y-1.5">
            <label className="text-neutral-600 dark:text-neutral-400 font-medium block">Upload PDF/DOCX/Text/LaTeX Paper:</label>
            <input
              type="file"
              accept=".pdf,.docx,.txt,.md,.tex,.bib"
              onChange={handleFileUpload}
              disabled={isExtractingFile || isAuditing || isVerifying}
              className="w-full p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-neutral-800 dark:text-neutral-200 text-xs focus:outline-none focus:border-black dark:focus:border-white"
            />
          </div>
          {isExtractingFile && (
            <p role="status" className="text-neutral-700 dark:text-neutral-300">Reading text from the selected file...</p>
          )}
          {uploadedFileName && (
            <p role="status" className="text-neutral-800 dark:text-neutral-200 font-medium">
              Loaded {uploadedFileName} ({inputText.length.toLocaleString()} characters).
            </p>
          )}

          <div className="space-y-1.5">
            <label className="text-neutral-600 dark:text-neutral-400 font-medium block">Or Paste Manuscript / BibTeX Text:</label>
            <textarea
              value={inputText}
              disabled={isExtractingFile || isAuditing || isVerifying}
              onChange={(e) => {
                setInputText(e.target.value);
                setUploadedFileName("");
                setUploadError("");
                setAuditMessage("");
                setReferences([]);
                setDefects([]);
              }}
              placeholder="Paste references or manuscript text here..."
              rows={8}
              className="w-full p-3 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 font-mono text-xs focus:outline-none focus:border-black dark:focus:border-white leading-relaxed"
            />
          </div>

          {uploadError && <p role="alert" className="text-neutral-900 dark:text-neutral-100 font-medium underline">{uploadError}</p>}

          <button
            onClick={runAudit}
            disabled={isAuditing || isVerifying || isExtractingFile}
            className="w-full py-2.5 rounded-xl bg-black hover:bg-neutral-800 dark:bg-white dark:hover:bg-neutral-200 text-white dark:text-black font-semibold text-xs transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {isAuditing || isVerifying ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <FileCheck className="w-4 h-4" />
            )}
            {isExtractingFile
              ? "Reading uploaded file..."
              : isVerifying
              ? "Verifying with Crossref..."
              : isAuditing
                ? "Auditing Citations..."
                : "Run RefChecker Citation Audit"}
          </button>
        </div>
      )}

      {/* TAB 4: Corrected BibTeX */}
      {activeTab === "bibtex" && (
        <div className="space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-neutral-900 dark:text-neutral-100">Corrected BibTeX Entries</h3>
            <button
              onClick={() =>
                handleCopy(
                  references
                    .filter((r) => r.correctedBibtex)
                    .map((r) => r.correctedBibtex)
                    .join("\n\n"),
                  "all-bib"
                )
              }
              className="px-3.5 py-1.5 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-900 dark:text-neutral-100 font-medium border border-neutral-200 dark:border-neutral-700 flex items-center gap-1.5"
            >
              <Copy className="w-3.5 h-3.5" />
              {copiedId === "all-bib" ? "Copied All" : "Copy BibTeX"}
            </button>
          </div>

          <pre className="p-4 rounded-2xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 font-mono text-neutral-900 dark:text-neutral-100 leading-relaxed overflow-x-auto">
            {references
              .filter((r) => r.correctedBibtex)
              .map((r) => r.correctedBibtex)
              .join("\n\n") || "% Run citation audit to generate BibTeX entries."}
          </pre>
        </div>
      )}
    </div>
  );
}
