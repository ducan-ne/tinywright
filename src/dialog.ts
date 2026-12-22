import { run } from './run';

export class Dialog {
  private _dialog: any;

  constructor(dialog: any) {
    this._dialog = dialog;
  }

  type(): string {
    return this._dialog.type();
  }

  message(): string {
    return this._dialog.message();
  }

  defaultValue(): string {
    return this._dialog.defaultValue();
  }

  accept(promptText?: string): Promise<void> {
    return run(p => this._dialog.accept(p, promptText));
  }

  dismiss(): Promise<void> {
    return run(p => this._dialog.dismiss(p));
  }
}
