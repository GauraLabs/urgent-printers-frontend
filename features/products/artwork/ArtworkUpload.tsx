"use client";

import { useState, useCallback, useEffect, useRef, type KeyboardEvent, type MouseEvent } from "react";
import dynamic from "next/dynamic";
import { useDropzone, type FileRejection } from "react-dropzone";
import { UploadCloud, FileCheck2, X, AlertCircle, ExternalLink, Info, Loader2 } from "lucide-react";
import { SafeImage } from "@/components/common/SafeImage";
import { PRINT_SPECS } from "@/lib/constants/print-specs";
import { formatFileSize, cn } from "@/lib/utils";
import { useAuthStore } from "@/features/auth/store";
import { ensureAccessToken } from "@/features/auth/ensureAccessToken";
import { useMounted } from "@/hooks/useMounted";
import { ApiError } from "@/lib/api/client";
import { UPLOAD_MESSAGES, artworkMimeType, rejectionMessage, uploadArtworkFile, uploadErrorMessage } from "./uploadArtworkFile";

// Sign-in (and Firebase with it) is only downloaded once a guest wants to upload.
const loadSignInPanel = () => import("@/features/auth/SignInPanel").then((m) => m.SignInPanel);
const SignInPanel = dynamic(loadSignInPanel, {
  ssr: false,
  loading: () => (
    <div role="status" className="fixed inset-0 z-50 flex items-center justify-center bg-black/10">
      <Loader2 size={28} className="animate-spin text-primary" aria-hidden="true" />
      <span className="sr-only">Opening sign-in…</span>
    </div>
  ),
});

const PREVIEWABLE_IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp"]);

interface UploadedFile {
  name: string;
  size: number;
  previewUrl: string | null;
}

/** A picked file that isn't on the server yet. It lives in memory, so it survives signing in. */
interface PendingFile {
  file: File;
  status: "held" | "uploading" | "failed";
}

interface ArtworkUploadProps {
  onChange?: (fileKey: string, fileName: string) => void;
}

export function ArtworkUpload({ onChange }: ArtworkUploadProps) {
  const mounted = useMounted();
  const hydrated = useAuthStore((s) => s._isHydrated);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const token = useAuthStore((s) => s.token);
  const isGuest = mounted && hydrated && !isAuthenticated;
  const signedIn = mounted && isAuthenticated && !!token;

  const [file, setFile] = useState<UploadedFile | null>(null);
  const [pending, setPending] = useState<PendingFile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showSpecs, setShowSpecs] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [panelRequested, setPanelRequested] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  // A guest who tapped before picking: browsers only open the file picker from a tap, so ask for one.
  const [tappedAsGuest, setTappedAsGuest] = useState(false);
  const uploading = pending?.status === "uploading";
  const chooseNow = tappedAsGuest && signedIn && !pending && !file;

  const areaRef = useRef<HTMLDivElement>(null);
  const busyRef = useRef(false);

  // Tracks the currently-active blob: URL so it can be revoked on unmount
  // even if a stale closure holds an outdated `file` value.
  const previewUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
    };
  }, []);

  const openPanel = useCallback((expired: boolean): void => {
    setSessionExpired(expired);
    setPanelRequested(true);
    setPanelOpen(true);
  }, []);

  const upload = useCallback(
    async (picked: File): Promise<void> => {
      if (busyRef.current) return;
      setError(null);
      if (!useAuthStore.getState().isAuthenticated) {
        setPending({ file: picked, status: "held" });
        openPanel(false);
        return;
      }

      busyRef.current = true;
      setPending({ file: picked, status: "uploading" });
      const hold = (): void => {
        setPending({ file: picked, status: "held" });
        openPanel(true);
      };
      const fail = (message: string): void => {
        setPending({ file: picked, status: "failed" });
        setError(message);
      };
      try {
        const access = await ensureAccessToken();
        if (access.kind === "guest") return hold();
        if (access.kind === "offline") return fail(UPLOAD_MESSAGES.network);

        const fileKey = await uploadArtworkFile(picked, access.token);
        const previewUrl = PREVIEWABLE_IMAGE_MIMES.has(artworkMimeType(picked))
          ? URL.createObjectURL(picked)
          : null;
        previewUrlRef.current = previewUrl;
        setFile({ name: picked.name, size: picked.size, previewUrl });
        setPending(null);
        onChange?.(fileKey, picked.name);
      } catch (err) {
        // apiFetch has already refreshed and retried; signed out here means the server refused the refresh.
        if (err instanceof ApiError && err.status === 401 && !useAuthStore.getState().isAuthenticated) hold();
        else fail(uploadErrorMessage(err));
      } finally {
        busyRef.current = false;
      }
    },
    [onChange, openPanel]
  );

  // A held file uploads the moment the customer signs in.
  useEffect(() => {
    if (pending?.status !== "held") return;
    return useAuthStore.subscribe((auth) => {
      if (auth.isAuthenticated && auth.token) void upload(pending.file);
    });
  }, [pending, upload]);

  const onDrop = useCallback(
    (accepted: File[], rejected: FileRejection[]) => {
      if (rejected.length > 0) {
        setError(rejectionMessage(rejected[0]));
        return;
      }
      const picked = accepted[0];
      if (!picked) return;
      setTappedAsGuest(false);
      void upload(picked);
    },
    [upload]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      "application/pdf": [".pdf"],
      "application/postscript": [".ai"],
      "image/vnd.adobe.photoshop": [".psd"],
      "image/png": [".png"],
      "image/jpeg": [".jpg", ".jpeg"],
    },
    maxFiles: 1,
    maxSize: PRINT_SPECS.maxFileSizeBytes,
    disabled: uploading,
  });

  // Guests get the sign-in panel instead of the file picker; dragging a file in still works.
  function interceptGuest(event: MouseEvent | KeyboardEvent): void {
    const auth = useAuthStore.getState();
    if (!auth._isHydrated || auth.isAuthenticated) return;
    if ("key" in event && event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    event.stopPropagation();
    setTappedAsGuest(true);
    openPanel(false);
  }

  function preloadPanel(): void {
    if (isGuest) void loadSignInPanel().catch(() => {});
  }

  function handleRemove() {
    if (file?.previewUrl) {
      URL.revokeObjectURL(file.previewUrl);
      previewUrlRef.current = null;
    }
    setFile(null);
    setError(null);
    onChange?.("", "");
  }

  function removePending(): void {
    setPending(null);
    setError(null);
    areaRef.current?.focus();
  }

  function focusAfterPanel(): HTMLElement | null {
    const target = areaRef.current?.querySelector<HTMLElement>("[data-upload-focus]");
    return target && (target.tagName === "BUTTON" || target.tabIndex >= 0) ? target : areaRef.current;
  }

  const status = uploading
    ? `Uploading ${pending.file.name}…`
    : pending?.status === "held"
      ? `${pending.file.name} is ready. Sign in to finish uploading.`
      : file
        ? `${file.name} uploaded.`
        : chooseNow
          ? "You're signed in. Choose your file."
          : "";

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          Upload Artwork
        </p>
        <span className="max-md:hidden text-[10px] text-muted-foreground">Optional — upload now or later</span>
        <button
          type="button"
          onClick={() => setShowSpecs((v) => !v)}
          aria-expanded={showSpecs}
          aria-controls="artwork-specs"
          aria-label="Artwork requirements"
          className="md:hidden flex h-11 w-11 -my-3 items-center justify-center rounded-full text-primary hover:bg-muted"
        >
          <Info size={16} aria-hidden="true" />
        </button>
      </div>

      <p role="status" className="sr-only">{status}</p>

      {/* Dropzone / uploading / waiting / success states */}
      <div ref={areaRef} tabIndex={-1} className="outline-none">
      {!file && (!pending || uploading) ? (
        <div
          {...getRootProps({
            role: "button",
            "aria-disabled": uploading,
            onClick: interceptGuest,
            onKeyDown: interceptGuest,
            onPointerEnter: preloadPanel,
            onFocus: preloadPanel,
          })}
          data-upload-focus
          className={cn(
            "flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-8 cursor-pointer shadow-sm",
            "max-md:flex-row max-md:justify-start max-md:gap-3 max-md:rounded-xl max-md:border max-md:p-3 max-md:min-h-14 max-md:shadow-none",
            "transition-all text-center max-md:text-left",
            "focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
            uploading && "pointer-events-none opacity-70",
            isDragActive || chooseNow
              ? "border-primary bg-primary/5 scale-[1.01]"
              : "border-border hover:border-primary/50 hover:bg-muted/50"
          )}
        >
          <input {...getInputProps({ "aria-label": "Upload artwork file" })} />
          <div className={cn(
            "w-12 h-12 max-md:w-9 max-md:h-9 shrink-0 rounded-xl flex items-center justify-center",
            isDragActive ? "bg-primary/10" : "bg-muted"
          )}>
            {uploading
              ? <Loader2 size={22} className="text-primary animate-spin" />
              : <UploadCloud size={22} className={cn(isDragActive ? "text-primary" : "text-muted-foreground")} />
            }
          </div>
          {chooseNow ? (
            <div className="flex flex-col items-center gap-2 max-md:items-start max-md:gap-1">
              <p className="text-sm font-medium">You&apos;re signed in</p>
              <span className="inline-flex min-h-11 items-center rounded-xl bg-brand-orange px-5 text-sm font-semibold text-brand-orange-foreground">
                Choose your file
              </span>
            </div>
          ) : (
            <>
              <div className="md:hidden">
                <p className="text-sm font-medium">
                  {uploading ? "Uploading…" : "Tap to upload artwork (optional)"}
                </p>
                {isGuest && <p className="text-xs text-muted-foreground">Sign in to upload</p>}
              </div>
              <div className="max-md:hidden">
                <p className="text-sm font-medium">
                  {uploading ? "Uploading…" : isDragActive ? "Drop it here!" : "Drag & drop your artwork"}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  PDF, AI, PSD, PNG, JPG · Max 100MB
                </p>
                {isGuest && <p className="text-xs text-muted-foreground mt-1">Sign in to upload</p>}
              </div>
              {!uploading && (
                <span className="max-md:hidden text-xs text-primary font-medium underline underline-offset-2">
                  or click to browse files
                </span>
              )}
            </>
          )}
        </div>
      ) : file ? (
        <div className="flex items-center gap-3 p-4 rounded-2xl border border-success/40 bg-success/5 shadow-sm">
          {file.previewUrl ? (
            <div className="relative w-10 h-10 rounded-xl overflow-hidden shrink-0 border border-success/40">
              {/* blob: object URL — next/image auto-marks these unoptimized, no remotePattern needed */}
              <SafeImage src={file.previewUrl} alt={file.name} fill sizes="40px" className="object-cover" />
            </div>
          ) : (
            <div className="w-10 h-10 rounded-xl bg-success/10 flex items-center justify-center shrink-0">
              <FileCheck2 size={18} className="text-success" />
            </div>
          )}
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{file.name}</p>
            <p className="text-xs text-muted-foreground">{formatFileSize(file.size)}</p>
          </div>
          <button
            type="button"
            onClick={handleRemove}
            aria-label="Remove file"
            className="shrink-0 size-11 -mr-2 flex items-center justify-center rounded-full hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
          >
            <X size={14} />
          </button>
        </div>
      ) : pending ? (
        <div className="flex flex-col gap-3 p-4 rounded-2xl border border-primary/40 bg-primary/5 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center shrink-0">
              <UploadCloud size={18} className="text-primary" aria-hidden="true" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{pending.file.name}</p>
              <p className="text-xs text-muted-foreground">
                {pending.status === "held" ? "Sign in to finish uploading" : "Not uploaded yet"}
              </p>
            </div>
            <button
              type="button"
              onClick={removePending}
              aria-label="Remove file"
              className="shrink-0 size-11 -mr-2 flex items-center justify-center rounded-full hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
            >
              <X size={14} />
            </button>
          </div>
          <button
            type="button"
            data-upload-focus
            onClick={() => (pending.status === "held" ? openPanel(sessionExpired) : void upload(pending.file))}
            className="min-h-11 w-full rounded-xl bg-brand-orange text-sm font-semibold text-brand-orange-foreground hover:bg-brand-orange/90 transition-colors"
          >
            {pending.status === "held" ? "Sign in" : "Try again"}
          </button>
        </div>
      ) : null}
      </div>

      {/* Error */}
      {error && (
        <div role="alert" className="flex items-start gap-2 text-destructive text-xs p-3 rounded-xl bg-destructive/5 border border-destructive/20">
          <AlertCircle size={13} className="shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Spec requirements */}
      <div id="artwork-specs" className={cn("flex items-start gap-2 text-xs text-muted-foreground p-3 rounded-xl bg-muted/50 border border-border shadow-sm", !showSpecs && "max-md:hidden")}>
        <Info size={13} className="shrink-0 mt-0.5 text-primary" />
        <div className="space-y-0.5">
          <p>
            <span className="font-semibold text-foreground">Minimum {PRINT_SPECS.minDpi} DPI</span> for sharp print quality
          </p>
          <p>
            <span className="font-semibold text-foreground">{PRINT_SPECS.bleedMm}mm bleed</span> on all sides to avoid white borders
          </p>
          <p>Accepted: PDF, AI, PSD, PNG, JPG</p>
        </div>
      </div>

      {/* Canva CTA */}
      <div className="flex items-center justify-between p-3 max-md:py-2 rounded-xl border border-border bg-card shadow-sm">
        <div>
          <p className="text-xs font-semibold">No design ready?</p>
          <p className="max-md:hidden text-[11px] text-muted-foreground">Create one free on Canva</p>
        </div>
        <a
          href={PRINT_SPECS.canvaUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold",
            "bg-[#7D2AE8] text-white hover:bg-[#6a25c7] transition-colors"
          )}
        >
          Open Canva <ExternalLink size={11} />
        </a>
      </div>

      {panelRequested && (
        <SignInPanel
          open={panelOpen}
          onClose={() => setPanelOpen(false)}
          finalFocus={focusAfterPanel}
          title={sessionExpired ? "Sign in again" : "Sign in to upload"}
          description={
            pending
              ? `${pending.file.name} is ready and uploads as soon as you sign in. Your options stay as you set them.`
              : "Your options stay as you set them."
          }
        />
      )}
    </div>
  );
}
