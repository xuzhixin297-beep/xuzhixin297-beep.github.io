import { useCallback, useEffect, useRef, useState } from "react";
import { Excalidraw, exportToSvg } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import { isChinesePage, t } from "../lib/forum-i18n.js";

const EMPTY_APP_STATE = {
    viewBackgroundColor: "#ffffff",
    currentItemStrokeColor: "#1e293b",
    currentItemBackgroundColor: "transparent",
};

export default function DrawingTool() {
    const [open, setOpen] = useState(false);
    const [hasDrawing, setHasDrawing] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const apiRef = useRef(null);
    const initialRef = useRef(null);

    const openBoard = useCallback((json = null) => {
        initialRef.current = json;
        setError("");
        setOpen(true);
    }, []);

    useEffect(() => {
        function handleEdit(event) {
            openBoard(event.detail?.json ?? null);
        }

        window.addEventListener("forum:drawing-edit", handleEdit);
        return () => window.removeEventListener("forum:drawing-edit", handleEdit);
    }, [openBoard]);

    useEffect(() => {
        function onKey(event) {
            if (event.key === "Escape" && open) setOpen(false);
        }
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [open]);

    async function save() {
        const api = apiRef.current;
        if (!api) {
            setError(t("The drawing board is still loading. Try again in a moment."));
            return;
        }

        setSaving(true);
        setError("");

        try {
            const elements = api.getSceneElements();
            if (!elements || elements.length === 0) {
                setError(t("Draw something first, or cancel to keep the post unchanged."));
                setSaving(false);
                return;
            }

            const svg = await exportToSvg({
                elements,
                appState: {
                    exportBackground: true,
                    viewBackgroundColor: "#ffffff",
                    exportWithDarkMode: false,
                    exportScale: 2,
                },
                files: api.getFiles(),
            });

            svg.setAttribute("style", "max-width:100%;height:auto;background:#ffffff");
            svg.setAttribute("role", "img");
            svg.setAttribute("aria-label", t("Hand-drawn diagram attached to this discussion"));

            window.dispatchEvent(
                new CustomEvent("forum:drawing-saved", {
                    detail: {
                        svg: svg.outerHTML,
                        json: JSON.stringify(elements),
                    },
                })
            );

            setHasDrawing(true);
            setOpen(false);
        } catch (err) {
            console.error(err);
            setError(t("Unable to export the drawing. Please try again."));
        } finally {
            setSaving(false);
        }
    }

    function buildInitialData() {
        const raw = initialRef.current;
        if (!raw) {
            return { appState: { ...EMPTY_APP_STATE, theme: "light" } };
        }

        try {
            const elements = JSON.parse(raw);
            return {
                elements,
                appState: { ...EMPTY_APP_STATE, theme: "light" },
            };
        } catch {
            return { appState: { ...EMPTY_APP_STATE, theme: "light" } };
        }
    }

    return (
        <>
            <button
                type="button"
                className="forum-button forum-button--ghost forum-button--small"
                onClick={() => openBoard()}
            >
                {hasDrawing ? t("Edit drawing") : t("Open drawing board")}
            </button>

            {open && (
                <div className="drawing-frame" role="dialog" aria-modal="true" aria-label={t("Drawing board")}>
                    <div className="drawing-frame__bar">
                        <strong>{t("Drawing board")}</strong>
                        <span style={{ fontSize: "0.82rem", opacity: 0.75 }}>
                            {t("Excalidraw — shapes, arrows, freehand, text and LaTeX")}
                        </span>
                        {error && <span style={{ color: "#b91c1c", fontSize: "0.82rem" }}>{error}</span>}
                        <button
                            type="button"
                            className="forum-button forum-button--ghost forum-button--small"
                            onClick={() => setOpen(false)}
                        >
                            {t("Cancel")}
                        </button>
                        <button
                            type="button"
                            className="forum-button forum-button--small"
                            onClick={save}
                            disabled={saving}
                        >
                            {saving ? t("Exporting…") : t("Insert drawing")}
                        </button>
                    </div>
                    <div className="drawing-frame__body">
                        <Excalidraw
                            excalidrawAPI={(api) => {
                                apiRef.current = api;
                            }}
                            initialData={buildInitialData()}
                            langCode={isChinesePage() ? "zh-CN" : "en"}
                            theme="light"
                            UIOptions={{ canvasActions: { loadScene: false } }}
                        />
                    </div>
                </div>
            )}
        </>
    );
}
