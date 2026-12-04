import { useCallback, useEffect, useState } from "react";

// Light / dark theme. The choice is saved in localStorage and applied as
// <html data-theme="light|dark">; every colour in styles/theme.css reads from that.

const STORAGE_KEY = "ow-theme";
const EVENT = "ow-theme-change";

export const getInitialTheme = () => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "light" || saved === "dark") return saved;
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
};

export const applyTheme = (theme) => {
    document.documentElement.setAttribute("data-theme", theme);
};

export const useTheme = () => {
    const [theme, setThemeState] = useState(
        () => document.documentElement.getAttribute("data-theme") || getInitialTheme()
    );

    // keep every component using this hook in sync
    useEffect(() => {
        const onChange = (e) => setThemeState(e.detail);
        window.addEventListener(EVENT, onChange);
        return () => window.removeEventListener(EVENT, onChange);
    }, []);

    const setTheme = useCallback((next) => {
        localStorage.setItem(STORAGE_KEY, next);
        applyTheme(next);
        window.dispatchEvent(new CustomEvent(EVENT, { detail: next }));
    }, []);

    const toggleTheme = useCallback(
        () => setTheme(theme === "dark" ? "light" : "dark"),
        [theme, setTheme]
    );

    return { theme, setTheme, toggleTheme };
};
