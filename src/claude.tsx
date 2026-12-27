import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import "./index.css"
import { LanguageProvider } from "@/components/language-provider"
import { ThemeProvider } from "@/components/theme-provider"
import { ClaudeScreen } from "@/screens/claude/ClaudeScreen"

// The entry of yaffleapp.com/claude (claude.html), where people connect Claude
// to their food log. Built on its own (vite.claude.config.ts), so the app's
// own bundle and its offline cache don't change for it.

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <LanguageProvider>
        <ClaudeScreen />
      </LanguageProvider>
    </ThemeProvider>
  </StrictMode>
)
