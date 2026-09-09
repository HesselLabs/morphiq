import type { PropsWithChildren } from "react";
import { I18nProvider } from "../lib/i18n";
import { AnalysisStoreProvider } from "../stores/analysis-store";

export function Providers({ children }: PropsWithChildren) {
  return (
    <I18nProvider>
      <AnalysisStoreProvider>{children}</AnalysisStoreProvider>
    </I18nProvider>
  );
}
