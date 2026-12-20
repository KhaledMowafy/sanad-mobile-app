import type { ErrorReporter } from '@/application/ports/error-reporter';

type CrashlyticsModule = typeof import('@react-native-firebase/crashlytics');

/**
 * Reports to Firebase Crashlytics. The native module is missing in Expo Go and on the web, and
 * reporting must never be the thing that breaks the app, so every call is guarded and quietly
 * does nothing when Crashlytics is not there.
 */
export class CrashlyticsErrorReporter implements ErrorReporter {
  private module: CrashlyticsModule | null | undefined;

  private load(): CrashlyticsModule | null {
    if (this.module !== undefined) return this.module;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      this.module = require('@react-native-firebase/crashlytics') as CrashlyticsModule;
    } catch {
      this.module = null;
    }
    return this.module;
  }

  recordError(error: unknown, context?: string): void {
    try {
      const crashlytics = this.load();
      if (!crashlytics) return;
      const instance = crashlytics.getCrashlytics();
      if (context) crashlytics.log(instance, context);
      crashlytics.recordError(instance, error instanceof Error ? error : new Error(String(error)));
    } catch {
      // Reporting is best effort.
    }
  }

  log(message: string): void {
    try {
      const crashlytics = this.load();
      if (crashlytics) crashlytics.log(crashlytics.getCrashlytics(), message);
    } catch {
      // Reporting is best effort.
    }
  }
}
