import { httpResource } from '@angular/common/http';
import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  Api, CurrentEnv, errorMessage, OPS, type AuditEntry, type Clause, type EnvConfig, type Evaluation,
  type FlagDetail, type Op, type Serve, type Value,
} from '../api';
import { describeChanges, OP_LABELS, show } from '../changes';
import { Confirm, Serving, Signal } from '../widgets';

type Draft = Omit<EnvConfig, 'updatedAt'>;
const NUMERIC_OPS: Op[] = ['lt', 'lte', 'gt', 'gte'];
const clone = <T,>(v: T): T => structuredClone(v);

@Component({
  selector: 'app-flag-detail',
  imports: [RouterLink, DatePipe, Signal, Serving],
  template: `
    <a routerLink="/" class="back">Back to all flags</a>
    @if (flag.value(); as f) {
      <div class="page-head">
        <app-signal [key]="f.key" [lowered]="!draft()?.enabled" [size]="72" />
        <div class="title">
          <h1>{{ f.name }}</h1>
          <code class="muted">{{ f.key }}</code>
          @if (f.description) { <p>{{ f.description }}</p> }
        </div>
        <button class="btn danger ghost" (click)="archive(f.key)">Archive</button>
      </div>

      <div class="columns"><div>
      @if (draft(); as d) {
        <section class="card toggle-card" [class.on]="d.enabled">
          <button class="switch" role="switch" aria-label="Flag enabled" [attr.aria-checked]="d.enabled" (click)="patch((x) => (x.enabled = !x.enabled))">
            <span class="knob"></span>
          </button>
          <div>
            <strong>{{ d.enabled ? 'On' : 'Off' }} in <span class="env-badge" [class.prod]="env.key() === 'production'">{{ env.key() }}</span></strong>
            <p class="muted small">
              @if (d.enabled) { The rules below decide what each user gets. }
              @else { Everyone gets <b>{{ show(f.variations[d.offVariation]) }}</b>. Rules are ignored. }
            </p>
          </div>
          <label class="inline">When off, serve
            <select (change)="patch((x) => (x.offVariation = +$any($event.target).value))">
              @for (v of f.variations; track $index) { <option [value]="$index" [selected]="$index === d.offVariation">{{ show(v) }}</option> }
            </select>
          </label>
        </section>

        <section class="card">
          <header class="card-head"><h2>Targeting rules</h2><span class="muted small">The first rule that matches wins</span></header>
          @for (rule of d.rules; track rule.id; let ri = $index) {
            <div class="rule">
              <div class="rule-head">
                <span class="rule-n">{{ ri + 1 }}</span>
                <input class="rule-desc" aria-label="Rule name" placeholder="Name this rule" [value]="rule.description ?? ''"
                       (change)="patch((x) => (x.rules[ri].description = $any($event.target).value || undefined))" />
                <button class="btn ghost small" [disabled]="ri === 0" (click)="moveRule(ri, -1)" aria-label="Move up">↑</button>
                <button class="btn ghost small" [disabled]="ri === d.rules.length - 1" (click)="moveRule(ri, 1)" aria-label="Move down">↓</button>
                <button class="btn ghost small danger" (click)="patch((x) => x.rules.splice(ri, 1))">Remove</button>
              </div>
              @for (c of rule.clauses; track $index; let ci = $index) {
                <div class="clause">
                  <span class="muted">{{ ci === 0 ? 'If' : 'and' }}</span>
                  <input class="attr" aria-label="Attribute" placeholder="attribute" [value]="c.attribute" (change)="setClause(ri, ci, { attribute: $any($event.target).value })" />
                  <select aria-label="Match or exclude" (change)="setClause(ri, ci, { negate: $any($event.target).value === 'not' })">
                    <option value="" [selected]="!c.negate">if</option><option value="not" [selected]="c.negate">not</option>
                  </select>
                  <select aria-label="Operator" (change)="setOp(ri, ci, $any($event.target).value)">
                    @for (op of ops; track op) { <option [value]="op" [selected]="op === c.op">{{ opLabel[op] }}</option> }
                  </select>
                  <input class="vals" aria-label="Values, comma separated" placeholder="EC, CO, PE" [value]="c.values.join(', ')"
                         (change)="setValues(ri, ci, $any($event.target).value)" />
                  <button class="btn ghost small" [disabled]="rule.clauses.length === 1" (click)="patch((x) => x.rules[ri].clauses.splice(ci, 1))" aria-label="Remove condition">✕</button>
                </div>
              }
              <button class="btn ghost small" (click)="patch((x) => x.rules[ri].clauses.push(newClause()))">Add condition</button>
              <div class="serve-row">
                <span class="muted">serve</span>
                <select aria-label="Serve" (change)="setServe('rule', ri, $any($event.target).value)">
                  @for (v of f.variations; track $index) { <option [value]="$index" [selected]="isVariation(rule.serve, $index)">{{ show(v) }}</option> }
                  <option value="rollout" [selected]="isRollout(rule.serve)">percentage rollout</option>
                </select>
              </div>
              @if (rollout(rule.serve); as r) {
                <div class="rollout"><div class="weights">
                  @for (w of r.rollout; track $index; let wi = $index) {
                    <label class="pct">{{ show(f.variations[w.variation]) }}
                      <input type="number" min="0" max="100" step="0.1" [value]="w.weight / 1000"
                             (change)="setWeight('rule', ri, wi, $any($event.target).value)" />%
                    </label>
                  }
                  <span class="sum" [class.bad]="sum(r) !== 100000">= {{ sum(r) / 1000 }}%</span></div>
                  <app-serving [serve]="rule.serve" [variations]="f.variations" />
                </div>
              }
            </div>
          } @empty {
            <p class="muted">No rules. Everyone gets the default below.</p>
          }
          <button class="btn small" (click)="addRule()">Add rule</button>
        </section>

        <section class="card">
          <header class="card-head"><h2>Default rule</h2><span class="muted small">For everyone else</span></header>
          <div class="serve-row">
            <span class="muted">serve</span>
            <select aria-label="Serve by default" (change)="setServe('fallthrough', 0, $any($event.target).value)">
              @for (v of f.variations; track $index) { <option [value]="$index" [selected]="isVariation(d.fallthrough, $index)">{{ show(v) }}</option> }
              <option value="rollout" [selected]="isRollout(d.fallthrough)">percentage rollout</option>
            </select>
          </div>
          @if (rollout(d.fallthrough); as r) {
            <div class="rollout"><div class="weights">
              @for (w of r.rollout; track $index; let wi = $index) {
                <label class="pct">{{ show(f.variations[w.variation]) }}
                  <input type="number" min="0" max="100" step="0.1" [value]="w.weight / 1000"
                         (change)="setWeight('fallthrough', 0, wi, $any($event.target).value)" />%
                </label>
              }
              <span class="sum" [class.bad]="sum(r) !== 100000">= {{ sum(r) / 1000 }}%</span></div>
              <app-serving [serve]="d.fallthrough" [variations]="f.variations" />
            </div>
          }
        </section>

        <div class="savebar" [class.visible]="dirty()" role="region" aria-label="Unsaved changes">
          <div>
            <strong>Not saved in <span class="env-badge" [class.prod]="env.key() === 'production'">{{ env.key() }}</span></strong>
            <ul class="changes">@for (c of changes(); track $index) { <li>{{ c }}</li> }</ul>
          </div>
          <div class="buttons">
            <button class="btn" (click)="reset()">Discard</button>
            <button class="btn primary" [disabled]="saving()" (click)="save(f.key)">{{ saving() ? 'Saving…' : 'Save changes' }}</button>
          </div>
          @if (saveError()) { <span class="error" role="alert">{{ saveError() }}</span> }
        </div>
      }
      </div>

      <div>
        <section class="card">
          <header class="card-head"><h2>What would this user get?</h2></header>
          <p class="muted small">Uses the saved rules, exactly as your services do.</p>
          <textarea #ctx rows="7" aria-label="User, as JSON" [value]="sampleContext"></textarea>
          <button class="btn small" (click)="explain(f.key, ctx.value)">Evaluate</button>
          @if (evaluation(); as ev) {
            <dl class="explain">
              <dt>Gets</dt><dd><b>{{ show(ev.value) }}</b></dd>
              <dt>Because</dt><dd>{{ reasonText(ev) }}</dd>
              @if (ev.bucket !== undefined) { <dt>Position</dt><dd>{{ (ev.bucket / 1000).toFixed(3) }}% of the rollout</dd> }
            </dl>
          }
          @if (explainError()) { <p class="error">{{ explainError() }}</p> }
        </section>

        <section class="card">
          <header class="card-head"><h2>History</h2></header>
          <ol class="audit">
            @for (a of audit.value() ?? []; track a.id) {
              <li><span><b>{{ a.actor }}</b> {{ a.action }} @if (a.env) { in <span class="env-badge" [class.prod]="a.env === 'production'">{{ a.env }}</span> }</span>
                <span class="muted small">{{ a.createdAt | date: 'MMM d, HH:mm:ss' }}</span>
                @if (a.before && a.env === env.key()) {
                  <button class="btn small restore" (click)="restore(f.key, a)" title="Go back to how it was before this change">Restore</button>
                }
              </li>
            } @empty { <li class="muted">No changes yet.</li> }
          </ol>
        </section>
      </div></div>
    } @else if (flag.error()) {
      <div class="card empty"><strong>Flag not found</strong>It may have been archived.</div>
    }
  `,
})
export class FlagDetailPage {
  readonly key = input.required<string>();
  private api = inject(Api);
  private router = inject(Router);
  private confirm = inject(Confirm);
  protected env = inject(CurrentEnv);
  protected flag = httpResource<FlagDetail>(() => `/api/flags/${this.key()}`);
  protected audit = httpResource<AuditEntry[]>(() => `/api/flags/${this.key()}/audit`);

  protected ops = OPS;
  protected opLabel = OP_LABELS;
  protected sampleContext = JSON.stringify({ key: 'user-123', email: 'ana@acme.com', country: 'EC', plan: 'pro', appVersion: '2.4.1' }, null, 2);

  private saved = computed<Draft | undefined>(() => {
    const cfg = this.flag.value()?.envs[this.env.key()];
    if (!cfg) return undefined;
    const { updatedAt: _, ...rest } = cfg;
    return rest;
  });
  protected draft = signal<Draft | undefined>(undefined);
  protected dirty = computed(() => JSON.stringify(this.draft()) !== JSON.stringify(this.saved()));
  protected changes = computed(() => {
    const [before, after, flag] = [this.saved(), this.draft(), this.flag.value()];
    return before && after && flag ? describeChanges(before, after, flag.variations) : [];
  });
  protected saving = signal(false);
  protected saveError = signal('');
  protected evaluation = signal<Evaluation | undefined>(undefined);
  protected explainError = signal('');

  constructor() {
    // Reloading the flag or switching environment resets the editor to the saved config.
    effect(() => {
      const s = this.saved();
      this.draft.set(s ? clone(s) : undefined);
      this.saveError.set('');
    });
  }

  // ---- draft mutation helpers: every edit goes through patch() so signals see a new object
  patch(fn: (d: Draft) => unknown) {
    const next = clone(this.draft()!);
    fn(next);
    this.draft.set(next);
  }
  newClause(): Clause { return { attribute: 'country', op: 'in', values: [] }; }
  addRule() {
    this.patch((d) => d.rules.push({ id: crypto.randomUUID().slice(0, 8), clauses: [this.newClause()], serve: { variation: Math.min(1, this.flag.value()!.variations.length - 1) } }));
  }
  moveRule(i: number, dir: number) {
    this.patch((d) => { const [r] = d.rules.splice(i, 1); d.rules.splice(i + dir, 0, r); });
  }
  setClause(ri: number, ci: number, part: Partial<Clause>) {
    this.patch((d) => Object.assign(d.rules[ri].clauses[ci], part));
  }
  setOp(ri: number, ci: number, op: Op) {
    this.patch((d) => {
      const c = d.rules[ri].clauses[ci];
      c.op = op;
      c.values = c.values.map((v) => (NUMERIC_OPS.includes(op) ? Number(v) : String(v)));
    });
  }
  setValues(ri: number, ci: number, raw: string) {
    this.patch((d) => {
      const c = d.rules[ri].clauses[ci];
      const parts = raw.split(',').map((s) => s.trim()).filter(Boolean);
      c.values = NUMERIC_OPS.includes(c.op) ? parts.map(Number).filter((n) => !Number.isNaN(n)) : parts;
    });
  }
  setServe(where: 'rule' | 'fallthrough', ri: number, mode: string) {
    const n = this.flag.value()!.variations.length;
    // Even split; the first variation absorbs the remainder so weights always sum to exactly 100%.
    const s: Serve = mode === 'rollout'
      ? { rollout: Array.from({ length: n }, (_, i) => ({ variation: i, weight: Math.floor(100_000 / n) + (i === 0 ? 100_000 % n : 0) })) }
      : { variation: +mode };
    this.patch((d) => (where === 'rule' ? (d.rules[ri].serve = s) : (d.fallthrough = s)));
  }
  setWeight(where: 'rule' | 'fallthrough', ri: number, wi: number, pct: string) {
    const weight = Math.round(Math.max(0, Math.min(100, Number(pct) || 0)) * 1000);
    this.patch((d) => {
      const s = where === 'rule' ? d.rules[ri].serve : d.fallthrough;
      if ('rollout' in s) s.rollout[wi].weight = weight;
    });
  }

  isVariation(s: Serve, i: number) { return 'variation' in s && s.variation === i; }
  isRollout(s: Serve) { return 'rollout' in s; }
  rollout(s: Serve) { return 'rollout' in s ? s : null; }
  sum(r: { rollout: { weight: number }[] }) { return r.rollout.reduce((a, w) => a + w.weight, 0); }
  protected show = show;
  reasonText(ev: Evaluation): string {
    switch (ev.reason.kind) {
      case 'OFF': return 'flag is off';
      case 'FALLTHROUGH': return ev.bucket !== undefined ? 'default rule (percentage rollout)' : 'default rule';
      case 'RULE_MATCH': {
        const rule = this.saved()?.rules[ev.reason.ruleIndex!];
        return `matched rule ${ev.reason.ruleIndex! + 1}${rule?.description ? ` "${rule.description}"` : ''}`;
      }
      default: return ev.reason.error ?? ev.reason.kind;
    }
  }

  reset() { this.draft.set(clone(this.saved()!)); this.saveError.set(''); }

  async save(key: string) {
    const production = this.env.key() === 'production';
    if (production && !(await this.confirm.ask({ title: 'Save to production?', text: 'Live users see this within a second.', items: this.changes(), action: 'Save to production', production }))) return;
    this.saving.set(true);
    this.saveError.set('');
    try {
      await this.api.saveConfig(key, this.env.key(), this.draft()!);
      this.flag.reload();
      this.audit.reload();
    } catch (e) {
      this.saveError.set(errorMessage(e));
    } finally {
      this.saving.set(false);
    }
  }

  async explain(key: string, raw: string) {
    this.explainError.set('');
    this.evaluation.set(undefined);
    try {
      this.evaluation.set(await this.api.explain(key, this.env.key(), JSON.parse(raw)));
    } catch (e) {
      this.explainError.set(e instanceof SyntaxError ? 'Context must be valid JSON' : errorMessage(e));
    }
  }

  async restore(key: string, entry: AuditEntry) {
    if (!(await this.confirm.ask({ title: `Restore ${key}?`, text: `It goes back to how it was before ${entry.actor} ${entry.action} in ${this.env.key()}.`, action: 'Restore', production: this.env.key() === 'production' }))) return;
    try {
      await this.api.rollback(key, this.env.key(), entry.id);
      this.flag.reload();
      this.audit.reload();
    } catch (e) {
      this.saveError.set(errorMessage(e));
    }
  }

  async archive(key: string) {
    if (!(await this.confirm.ask({ title: `Archive ${key}?`, text: 'It disappears from every environment. Services fall back to the default written in their code.', action: 'Archive', production: true }))) return;
    try {
      await this.api.archive(key);
      this.router.navigateByUrl('/');
    } catch (e) {
      this.saveError.set(errorMessage(e));
    }
  }
}
