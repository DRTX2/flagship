import { afterRenderEffect, Component, computed, ElementRef, inject, Injectable, input, signal, viewChild } from '@angular/core';
import type { Serve, Value } from './api';
import { shares, show } from './changes';
import { signalFor } from './signal';

/** Decorative: the flag's name is always beside it. A flag that is off is drawn lowered. */
@Component({
  selector: 'app-signal',
  template: `
    <svg class="signal" [class.lowered]="lowered()" [attr.width]="size()" [attr.height]="size() * 0.75" viewBox="0 0 24 18" aria-hidden="true">
      <rect width="24" height="18" [attr.fill]="flag().field" /><path [attr.d]="flag().path" [attr.fill]="flag().charge" />
    </svg>`,
})
export class Signal {
  readonly key = input.required<string>();
  readonly lowered = input(false);
  readonly size = input(36);
  protected flag = computed(() => signalFor(this.key()));
}

/** What users are being served, split by share. */
@Component({
  selector: 'app-serving',
  template: `
    <div class="bar" [class.idle]="idle()" aria-hidden="true">
      @for (p of parts(); track p.variation) { <span [style.flex]="p.percent" [attr.data-v]="p.variation < 4 ? p.variation : 'other'"></span> }
    </div>
    <div class="parts" [class.idle]="idle()">
      @for (p of parts(); track p.variation) {
        <span><i [attr.data-v]="p.variation < 4 ? p.variation : 'other'"></i>{{ p.percent === 100 ? '' : p.percent + '% ' }}{{ p.text }}</span>
      }
    </div>`,
})
export class Serving {
  readonly serve = input.required<Serve>();
  readonly variations = input.required<Value[]>();
  readonly idle = input(false);
  protected parts = computed(() => shares(this.serve()).filter((p) => p.percent > 0).map((p) => ({ ...p, text: show(this.variations()[p.variation]) })));
}

interface Question { title: string; text?: string; items?: string[]; action: string; production?: boolean }

/** Asks before anything that reaches live users. Resolves to the person's answer. */
@Injectable({ providedIn: 'root' })
export class Confirm {
  readonly question = signal<Question | null>(null);
  private answer?: (ok: boolean) => void;

  ask(question: Question): Promise<boolean> {
    this.question.set(question);
    return new Promise((resolve) => { this.answer = resolve; });
  }
  close(ok: boolean) {
    this.question.set(null);
    this.answer?.(ok);
    this.answer = undefined;
  }
}

@Component({
  selector: 'app-confirm',
  template: `
    @if (confirm.question(); as q) {
      <dialog #box class="ask" [class.prod]="q.production" aria-labelledby="ask-title" (cancel)="confirm.close(false)">
        <h2 id="ask-title">{{ q.title }}</h2>
        @if (q.text) { <p>{{ q.text }}</p> }
        @if (q.items?.length) { <ul class="changes">@for (item of q.items; track $index) { <li>{{ item }}</li> }</ul> }
        <form (submit)="$event.preventDefault(); confirm.close(true)">
          <button type="button" class="btn" (click)="confirm.close(false)">Cancel</button>
          <button class="btn primary">{{ q.action }}</button>
        </form>
      </dialog>
    }`,
})
export class ConfirmDialog {
  protected confirm = inject(Confirm);
  private box = viewChild<ElementRef<HTMLDialogElement>>('box');
  constructor() {
    afterRenderEffect(() => {
      const dialog = this.box()?.nativeElement;
      if (dialog && !dialog.open) dialog.showModal();
    });
  }
}

const THEMES = [
  { id: 'day', label: 'Day', swatch: 'linear-gradient(135deg, #ffffff 50%, #1c2740 50%)' },
  { id: 'night', label: 'Night', swatch: 'linear-gradient(135deg, #141926 50%, #f2c230 50%)' },
  { id: 'sage', label: 'Sage, low glare', swatch: 'linear-gradient(135deg, #c0ccbf 50%, #1f5f3f 50%)' },
  { id: 'dusk', label: 'Dusk, soft dark', swatch: 'linear-gradient(135deg, #4b4b5e 50%, #e6c06a 50%)' },
];

/** Without a choice the page follows the system. public/theme.js applies a saved one before first paint. */
@Component({
  selector: 'app-themes',
  template: `
    <fieldset class="themes">
      <legend class="sr-only">Color theme</legend>
      @for (t of themes; track t.id) {
        <label [title]="t.label"><input type="radio" name="theme" [checked]="current() === t.id" [attr.aria-label]="t.label" (change)="pick(t.id)" /><span [style.background]="t.swatch"></span></label>
      }
    </fieldset>`,
})
export class Themes {
  protected themes = THEMES;
  protected current = signal(document.documentElement.dataset['theme']);
  pick(id: string) {
    this.current.set(id);
    document.documentElement.dataset['theme'] = id;
    try { localStorage.setItem('fs_theme', id); } catch { /* storage blocked: lasts until reload */ }
  }
}
