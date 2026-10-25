import { AbilityConstant, UIAbility, Want } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';

// The card opens the service with postCardAction router params { target: 'risk' | 'intervention' }.
// The target is handed to pages/Index through AppStorage; Index opens the intervention page when asked.
// Must match @StorageLink('myoguard.launchTarget') in pages/Index.ets.
const LAUNCH_TARGET_KEY: string = 'myoguard.launchTarget';

function readTarget(want: Want): string {
  const raw = want?.parameters?.params as string | undefined;
  if (raw === undefined) {
    return 'risk';
  }
  try {
    const params = JSON.parse(raw) as Record<string, string>;
    const t: string | undefined = params['target'];
    return t === undefined ? 'risk' : t;
  } catch (e) {
    return 'risk';
  }
}

export default class EntryAbility extends UIAbility {
  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    AppStorage.setOrCreate<string>(LAUNCH_TARGET_KEY, readTarget(want));
  }

  onNewWant(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    AppStorage.setOrCreate<string>(LAUNCH_TARGET_KEY, readTarget(want));
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    windowStage.loadContent('pages/Index', (err) => {
      if (err.code) {
        console.error(`[MyoGuard] loadContent failed: ${JSON.stringify(err)}`);
      }
    });
  }
}
