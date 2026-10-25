import { formBindingData, FormExtensionAbility, formInfo, formProvider } from '@kit.FormKit';
import { Want } from '@kit.AbilityKit';
import { BusinessError } from '@kit.BasicServicesKit';
import { CardData, loadCardData } from '../common/CardData';
import { Store } from '../common/Store';

const NEXT_REFRESH_MINUTES: number = 5;

export default class EntryFormAbility extends FormExtensionAbility {
  onAddForm(want: Want): formBindingData.FormBindingData {
    const formId = want.parameters?.[formInfo.FormParam.IDENTITY_KEY] as string;
    const store = new Store(this.context);
    if (formId !== undefined) {
      store.addFormId(formId);
      this.refresh(formId);
    }
    return formBindingData.createFormBindingData(new CardData());
  }

  onUpdateForm(formId: string): void {
    this.refresh(formId);
  }

  onFormEvent(formId: string, message: string): void {
    // The card's "刷新" button posts { action: 'message', params: { action: 'refresh' } }.
    this.refresh(formId);
  }

  onRemoveForm(formId: string): void {
    new Store(this.context).removeFormId(formId);
  }

  onAcquireFormState(want: Want): formInfo.FormState {
    return formInfo.FormState.READY;
  }

  private refresh(formId: string): void {
    const store = new Store(this.context);
    loadCardData(store).then((data: CardData) => {
      formProvider.updateForm(formId, formBindingData.createFormBindingData(data)).catch((err: BusinessError) => {
        console.error(`[MyoGuard] updateForm failed: ${err.code} ${err.message}`);
      });
      // Periodic refresh (form_config updateDuration) is at most every 30 min; while a session runs,
      // ask for the shortest allowed next refresh (5 min) so the card stays roughly current.
      if (data.levelText !== '未在监测' && data.levelText !== '未登录') {
        formProvider.setFormNextRefreshTime(formId, NEXT_REFRESH_MINUTES).catch((err: BusinessError) => {
          console.error(`[MyoGuard] setFormNextRefreshTime failed: ${err.code} ${err.message}`);
        });
      }
    });
  }
}
