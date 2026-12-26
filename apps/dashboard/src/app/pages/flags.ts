import { httpResource } from '@angular/common/http';
import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api, CurrentEnv, errorMessage, type Flag, type FlagRow, type Value } from '../api';
import { Serving, Signal } from '../widgets';

const DEFAULT_VARIATIONS: Record<Flag['kind'], string> = {
  boolean: 'false\ntrue',
  string: '"control"\n"treatment"',
  number: '10\n20',
  json: '{"limit": 10}\n{"limit": 50}',
};

@Component({
  selector: 'app-flags',
  imports: [RouterLink, DatePipe, Signal, Serving],
  template: `
    <div class="page-head">
      <div class="title"><h1>Feature flags</h1></div>
      <button class="btn primary" (click)="creating.set(!creating())">{{ creating() ? 'Cancel' : 'New flag' }}</button>
    </div>

    @if (creating()) {
      <form class="card create" (submit)="create($event)">
        <div class="grid-3">
          <label>Key<input name="key" required pattern="[a-z0-9][a-z0-9._\\-]{0,63}" placeholder="new-checkout" /></label>
          <label>Name<input name="name" required placeholder="New checkout flow" /></label>
          <label>Type
            <select name="kind" (change)="kind.set($any($event.target).value)">
              <option value="boolean">Boolean</option><option value="string">String</option>
              <option value="number">Number</option><option value="json">JSON</option>
            </select>
          </label>
        </div>
        <label>Description<input name="description" /></label>
        <label><span>Variations <span class="muted">(one JSON value per line; they cannot change later)</span></span>
          <textarea name="variations" rows="3" class="mono" [value]="defaults()"></textarea>
        </label>
        @if (createError()) { <p class="error" role="alert">{{ createError() }}</p> }
        <button class="btn primary">Create flag</button>
      </form>
    }

    @if (flags.isLoading() && !flags.hasValue()) {
      <div class="card skeleton" aria-busy="true"></div>
    } @else if (flags.error()) {
      <p class="error">Could not load the flags. Check that the API is up, then reload.</p>
    } @else if (!flags.value()?.length) {
      <div class="card empty"><strong>No flags yet</strong>Create one to ship a change without exposing it to everyone.</div>
    } @else {
      <div class="toolbar">
        <div class="tabs" role="group" aria-label="Filter by state">
          @for (s of states; track s.id) {
            <button type="button" [attr.aria-pressed]="state() === s.id" (click)="state.set(s.id)">{{ s.label }} ({{ count(s.id) }})</button>
          }
        </div>
        <input class="search" type="search" placeholder="Name or key" aria-label="Filter flags" (input)="query.set($any($event.target).value)" />
      </div>
      <div class="card list">
        @for (f of filtered(); track f.key) {
          <a class="flag-row" [routerLink]="['/flags', f.key]">
            <app-signal [key]="f.key" [lowered]="!f.enabled" />
            <span class="flag-main"><strong>{{ f.name }}</strong><code>{{ f.key }}</code></span>
            <span class="state" [class.on]="f.enabled">{{ f.enabled ? 'On' : 'Off' }}</span>
            <app-serving [serve]="f.enabled ? f.fallthrough : { variation: f.offVariation }" [variations]="f.variations" [idle]="!f.enabled" />
            <span class="muted small when">{{ f.ruleCount ? f.ruleCount + (f.ruleCount > 1 ? ' rules' : ' rule') : 'No rules' }}<br />{{ f.updatedAt | date: 'MMM d, HH:mm' }}</span>
          </a>
        } @empty { <p class="empty"><strong>No flag matches</strong>Try another word or show all states.</p> }
      </div>
    }
  `,
})
export class Flags {
  private api = inject(Api);
  private router = inject(Router);
  protected env = inject(CurrentEnv);
  protected flags = httpResource<FlagRow[]>(() => `/api/flags?env=${this.env.key()}`);
  protected query = signal('');
  protected creating = signal(false);
  protected createError = signal('');
  protected kind = signal<Flag['kind']>('boolean');
  protected defaults = computed(() => DEFAULT_VARIATIONS[this.kind()]);
  protected states = [{ id: 'all', label: 'All' }, { id: 'on', label: 'On' }, { id: 'off', label: 'Off' }] as const;
  protected state = signal<'all' | 'on' | 'off'>('all');
  private inState = (id: 'all' | 'on' | 'off') => (this.flags.value() ?? []).filter((f) => id === 'all' || f.enabled === (id === 'on'));
  protected filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.inState(this.state()).filter((f) => !q || f.key.includes(q) || f.name.toLowerCase().includes(q));
  });

  count(id: 'all' | 'on' | 'off') { return this.inState(id).length; }

  async create(e: Event) {
    e.preventDefault();
    const data = new FormData(e.target as HTMLFormElement);
    let variations: Value[];
    try {
      variations = String(data.get('variations')).split('\n').map((l) => l.trim()).filter(Boolean).map((l) => JSON.parse(l));
    } catch {
      this.createError.set('Each variation line must be valid JSON (strings need quotes)');
      return;
    }
    try {
      const { key } = await this.api.createFlag({
        key: String(data.get('key')), name: String(data.get('name')),
        description: String(data.get('description') || '') || undefined, kind: this.kind(), variations,
      });
      this.router.navigate(['/flags', key]);
    } catch (err) {
      this.createError.set(errorMessage(err));
    }
  }
}
