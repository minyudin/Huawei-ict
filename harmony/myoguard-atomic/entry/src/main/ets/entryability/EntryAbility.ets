import { AbilityConstant, UIAbility, Want } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';

// The card opens the service with postCardAction router params
// { target: 'risk' | 'intervention' | 'assistant', question?: string }.
// They are handed to pages/Index through AppStorage; Index opens the requested page.
// Keys must match the @StorageLink names in pages/Index.ets.
const LAUNCH_TARGET_KEY: string = 'myoguard.launchTarget';
const LAUNCH_QUESTION_KEY: string = 'myoguard.launchQuestion';

function readParam(want: Want, name: string, fallback: string): string {
  const raw = want?.parameters?.params as string | undefined;
  if (raw === undefined) {
    return fallback;
  }
  try {
    const params = JSON.parse(raw) as Record<string, string>;
    const v: string | undefined = params[name];
    return v === undefined ? fallback : v;
  } catch (e) {
    return fallback;
  }
}

function saveLaunch(want: Want): void {
  AppStorage.setOrCreate<string>(LAUNCH_QUESTION_KEY, readParam(want, 'question', ''));
  AppStorage.setOrCreate<string>(LAUNCH_TARGET_KEY, readParam(want, 'target', 'risk'));
}

export default class EntryAbility extends UIAbility {
  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    saveLaunch(want);
  }

  onNewWant(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    saveLaunch(want);
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    windowStage.loadContent('pages/Index', (err) => {
      if (err.code) {
        console.error(`[MyoGuard] loadContent failed: ${JSON.stringify(err)}`);
      }
    });
  }
}
