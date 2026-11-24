import { preferences } from '@kit.ArkData';
import { Context } from '@kit.AbilityKit';

// Persisted settings shared by the UIAbility pages and the FormExtensionAbility (same app sandbox).
const STORE_NAME: string = 'myoguard';
const KEY_BASE_URL: string = 'baseUrl';
const KEY_TOKEN: string = 'token';
const KEY_USER_ID: string = 'userId';
const KEY_NICKNAME: string = 'nickname';
const KEY_FORM_IDS: string = 'formIds';

export const DEFAULT_BASE_URL: string = 'http://192.168.1.100:8088/api/v1';

export class Store {
  private prefs: preferences.Preferences;

  constructor(context: Context) {
    this.prefs = preferences.getPreferencesSync(context, { name: STORE_NAME });
  }

  baseUrl(): string {
    return this.prefs.getSync(KEY_BASE_URL, DEFAULT_BASE_URL) as string;
  }

  token(): string {
    return this.prefs.getSync(KEY_TOKEN, '') as string;
  }

  userId(): string {
    return this.prefs.getSync(KEY_USER_ID, '') as string;
  }

  nickname(): string {
    return this.prefs.getSync(KEY_NICKNAME, '') as string;
  }

  async saveLogin(baseUrl: string, token: string, userId: string, nickname: string): Promise<void> {
    this.prefs.putSync(KEY_BASE_URL, baseUrl);
    this.prefs.putSync(KEY_TOKEN, token);
    this.prefs.putSync(KEY_USER_ID, userId);
    this.prefs.putSync(KEY_NICKNAME, nickname);
    await this.prefs.flush();
  }

  async clearLogin(): Promise<void> {
    this.prefs.deleteSync(KEY_TOKEN);
    this.prefs.deleteSync(KEY_USER_ID);
    this.prefs.deleteSync(KEY_NICKNAME);
    await this.prefs.flush();
  }

  formIds(): string[] {
    const raw = this.prefs.getSync(KEY_FORM_IDS, '') as string;
    return raw.length === 0 ? [] : raw.split(',');
  }

  async addFormId(formId: string): Promise<void> {
    const ids = this.formIds().filter((id: string) => id !== formId);
    ids.push(formId);
    this.prefs.putSync(KEY_FORM_IDS, ids.join(','));
    await this.prefs.flush();
  }

  async removeFormId(formId: string): Promise<void> {
    const ids = this.formIds().filter((id: string) => id !== formId);
    this.prefs.putSync(KEY_FORM_IDS, ids.join(','));
    await this.prefs.flush();
  }
}
