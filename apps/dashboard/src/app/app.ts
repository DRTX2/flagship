import { httpResource } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Auth, CurrentEnv, type Environment } from './api';
import { ConfirmDialog, Themes } from './widgets';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, ConfirmDialog, Themes],
  template: `
    @if (auth.token()) {
      <a href="#main" class="skip" (click)="$event.preventDefault(); main.focus()">Skip to content</a>
      <header class="topbar" [class.prod]="env.key() === 'production'">
        <a routerLink="/" class="brand">
          <svg class="signal" width="28" height="21" viewBox="0 0 24 18" aria-hidden="true"><rect width="24" height="18" fill="#fff" /><path d="M12 1.5 22 9l-10 7.5L2 9z" fill="#c8323c" /></svg>
          Flagship
        </a>
        <nav aria-label="Primary">
          <a routerLink="/" routerLinkActive="active" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="{ exact: true }">Flags</a>
          <a routerLink="/environments" routerLinkActive="active" ariaCurrentWhenActive="page">Environments</a>
        </nav>
        <div class="end">
          <label class="env-picker">
            <span class="sr-only">Environment</span>
            <select (change)="env.set($any($event.target).value)">
              @for (e of envs.value() ?? []; track e.key) {
                <option [value]="e.key" [selected]="e.key === env.key()">{{ e.name }}</option>
              }
            </select>
          </label>
          <app-themes />
          <span class="who muted">{{ auth.actor() }}</span>
          <button class="btn ghost small" (click)="logout()">Sign out</button>
        </div>
      </header>
    }
    <main class="page" id="main" #main tabindex="-1"><router-outlet /></main>
    <app-confirm />
  `,
})
export class App {
  protected auth = inject(Auth);
  protected env = inject(CurrentEnv);
  private router = inject(Router);
  protected envs = httpResource<Environment[]>(() => (this.auth.token() ? '/api/environments' : undefined));

  logout() {
    this.auth.logout();
    this.router.navigateByUrl('/login');
  }
}
